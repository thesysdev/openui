// lang-core parser/parser.ts: parse, buildResult, extractStatements, classifyStatement, pickEntry,
// stateDefault, onlyBuiltinFunctions, collectQueryDeps, collectQueryReads, findQueryCycles,
// resolvesToComponentCall, containsComponent, emptyResult. (createParser is `Library.parse`.)

/// lang-core parser.ts: classifyStatement (Query/Mutation first, then `$name` state, else value).
func classifyStatement(_ raw: RawStmt, _ expr: ASTNode) -> Statement.Kind {
    if let c = expr.call, c.name == "Query" { return .query }
    if let c = expr.call, c.name == "Mutation" { return .mutation }
    if raw.idTokenKind == .stateVar { return .state }
    return .value
}

/// A `$name` at the end of streamed text that may still be growing (`$d` of `$dishes`).
struct PartialRef { let name: String; let statements: Set<String> }

/// Statements by name: a later definition replaces an earlier one in place (JavaScript `Map.set`).
/// It also keeps the value statements' ids and the statements `buildResult` must visit (state,
/// queries, mutations, state reads, depth cuts), so a result over many plain statements is cheap.
struct StatementTable: Sendable {
    private(set) var statements: [Statement] = []
    private var index: [String: Int] = [:]
    private(set) var valueIds: [String] = []
    private(set) var special: [Int] = []
    /// Every `$name` the statements read, first-read order (statement order, then read order).
    private(set) var stateReadOrder: [String] = []
    private var stateReadSet = Set<String>()
    mutating func set(_ s: Statement) {
        if let i = index[s.id] {
            let old = statements[i]
            statements[i] = s
            if old.kind != s.kind || old.isSpecial != s.isSpecial || old.stateReads != s.stateReads { rebuildLists() }
        } else {
            index[s.id] = statements.count
            if s.kind == .value { valueIds.append(s.id) }
            if s.isSpecial { special.append(statements.count) }
            for r in s.stateReads where stateReadSet.insert(r).inserted { stateReadOrder.append(r) }
            statements.append(s)
        }
    }
    private mutating func rebuildLists() {
        valueIds = statements.filter { $0.kind == .value }.map { $0.id }
        special = statements.indices.filter { statements[$0].isSpecial }
        stateReadOrder = []; stateReadSet = []
        for s in statements { for r in s.stateReads where stateReadSet.insert(r).inserted { stateReadOrder.append(r) } }
    }
    func has(_ id: String) -> Bool { index[id] != nil }
    subscript(_ id: String) -> Statement? { index[id].map { statements[$0] } }
    var isEmpty: Bool { statements.isEmpty }
    var count: Int { statements.count }
}

extension Statement {
    /// A statement buildResult visits on every result.
    var isSpecial: Bool { kind != .value || exceeded }
}

/// The completed statements plus a few pending ones over them, without copying the completed table
/// (the streaming parser builds one per push).
struct StatementView {
    let base: StatementTable
    private var overrides: [String: Statement] = [:]
    private var added = StatementTable()
    init(_ base: StatementTable) { self.base = base }
    mutating func set(_ s: Statement) {
        if base.has(s.id) { overrides[s.id] = s } else { added.set(s) }
    }
    func has(_ id: String) -> Bool { base.has(id) || added.has(id) }
    subscript(_ id: String) -> Statement? { overrides[id] ?? base[id] ?? added[id] }
    var isEmpty: Bool { base.isEmpty && added.isEmpty }
    var count: Int { base.count + added.count }
    /// In definition order (first definition's place, last definition's content).
    var statements: [Statement] {
        if overrides.isEmpty && added.isEmpty { return base.statements }
        return base.statements.map { overrides[$0.id] ?? $0 } + added.statements
    }
    /// Value statements' ids, in definition order.
    var valueIds: [String] {
        if overrides.isEmpty { return added.isEmpty ? base.valueIds : base.valueIds + added.valueIds }
        return statements.filter { $0.kind == .value }.map { $0.id }
    }
    /// The `$name`s to auto-declare, first-read order; a growing trailing `$name` read only by pending
    /// statements is left out (lang-core extractStatements).
    func stateReads(excluding p: PartialRef?) -> [String] {
        func reads(_ list: [Statement]) -> [String] {
            var seen = Set<String>(), out: [String] = []
            for s in list {
                for r in s.stateReads {
                    if let p, r == p.name, p.statements.contains(s.id) { continue }
                    if seen.insert(r).inserted { out.append(r) }
                }
            }
            return out
        }
        if !overrides.isEmpty { return reads(statements) }
        if added.isEmpty { return base.stateReadOrder }
        var out = base.stateReadOrder
        var seen = Set(out)
        for r in reads(added.statements) where seen.insert(r).inserted { out.append(r) }
        return out
    }

    /// The statements buildResult visits, in definition order.
    var specialStatements: [Statement] {
        if overrides.isEmpty { return base.special.map { base.statements[$0] } + added.special.map { added.statements[$0] } }
        return statements.filter { $0.isSpecial }
    }
}

/// Parses one raw statement (lang-core `parseExpression` + `classifyStatement`); `completed`: the
/// statement is known to be finished (never pending).
func parseStatement(_ raw: RawStmt, source: [UInt16], completed: Bool = false) -> Statement {
    let atEnd = raw.atEnd && !completed
    let parsed = parseExpression(raw.tokens, statementId: raw.id)
    let end = min(raw.end, source.count), start = min(raw.start, end)
    let text = Array(source[start..<end])
    return Statement(id: raw.id, kind: classifyStatement(raw, parsed.node), expr: parsed.node, exceeded: parsed.exceeded,
                     pending: atEnd, needsClosing: atEnd && autoClose(text).wasIncomplete, raw: text, stateReads: parsed.stateReads)
}

/// lang-core parser.ts: parse (and the streaming parser's result for a whole buffer). `streaming`
/// applies the stream rules: a trailing redefinition whose own text still needs closing does not
/// replace the completed statement, and unless `complete`, a growing trailing `$name` is not
/// auto-declared.
func parseProgram(_ input: [UInt16], library: Library, streaming: Bool, complete: Bool) -> ParseResult {
    let prepared = preprocess(input)
    if prepared.isEmpty { return emptyResult(library, incomplete: true) }
    let (text, wasIncomplete) = autoClose(prepared)
    let raws = split(tokenize(text))
    if raws.isEmpty { return emptyResult(library, incomplete: wasIncomplete) }
    var table = StatementView(StatementTable())
    for raw in raws {
        let s = parseStatement(raw, source: prepared)
        if streaming && table.has(s.id) && s.needsClosing { continue }
        table.set(s)
    }
    let partial = streaming && !complete ? trailingStateName(input, table.statements) : nil
    return buildResult(table, incomplete: wasIncomplete, statementCount: table.count, library: library, partialRef: partial)
}

/// lang-core parser.ts: the tail rule of `currentResult` (`/\$\w+$/` on the raw buffer, skipped when
/// the pending statement already spells the name in full).
func trailingStateName(_ source: [UInt16], _ statements: [Statement]) -> PartialRef? {
    var start = source.count
    while start > 0 && isWordUnit(source[start - 1]) { start -= 1 }
    guard start > 0, start < source.count, source[start - 1] == 36 else { return nil }
    let tail = Array(source[(start - 1)...])
    guard let pending = statements.last(where: { $0.pending }), pending.raw.count >= tail.count,
          pending.raw.suffix(tail.count).elementsEqual(tail),
          !containsStateName(Array(pending.raw.dropLast(tail.count)), tail) else { return nil }
    return PartialRef(name: stringOf(tail), statements: Set(statements.filter { $0.pending }.map { $0.id }))
}

/// `\$name(?!\w)` occurs in `source`.
private func containsStateName(_ source: [UInt16], _ name: [UInt16]) -> Bool {
    guard !name.isEmpty, source.count >= name.count else { return false }
    for i in 0...(source.count - name.count) where source[i..<(i + name.count)].elementsEqual(name) {
        if i + name.count == source.count || !isWordUnit(source[i + name.count]) { return true }
    }
    return false
}

/// lang-core parser.ts: emptyResult.
func emptyResult(_ library: Library, incomplete: Bool) -> ParseResult {
    ParseResult(root: nil, rootExpression: nil,
                meta: .init(incomplete: incomplete, unresolved: [], orphaned: [], statementCount: 0, errors: []),
                stateDeclarations: .empty, queryStatements: [], mutationStatements: [], library: library, program: [], shared: [])
}

/// lang-core parser.ts: isComponentCall (a library component: not `@`, built-in, Query or Mutation).
func isComponentCall(_ node: ASTNode?) -> Bool {
    guard let c = node?.call else { return false }
    return !c.isFunctionCall && !isBuiltin(c.name) && !isReservedCall(c.name)
}

/// lang-core parser.ts: pickEntry (`root`, else the first statement that calls the root component).
private func pickEntry(_ table: StatementView, _ rootName: String?) -> (id: String, fallback: Bool)? {
    if table.has("root") { return ("root", false) }
    for s in table.statements where s.kind == .value && isComponentCall(s.expr) && s.expr.call?.name == rootName {
        return (s.id, true)
    }
    return nil
}

/// lang-core parser.ts: resolvesToComponentCall (follow refs from the entry).
private func resolvesToComponentCall(_ node: ASTNode?, _ table: StatementView) -> Bool {
    var node = node, seen = Set<String>()
    while case .ref(let n)? = node?.kind, !seen.contains(n) {
        seen.insert(n)
        node = table[n]?.expr
    }
    return isComponentCall(node)
}

/// lang-core parser.ts: containsComponent.
private func containsComponent(_ node: ASTNode) -> Bool {
    var found = false
    node.walk { if isComponentCall($0) { found = true } }
    return found
}

/// lang-core parser.ts: collectQueryDeps (the `$state` names an expression reads, first-read order).
func collectQueryDeps(_ node: ASTNode?) -> [String] {
    guard let node else { return [] }
    var seen = Set<String>(), out: [String] = []
    node.walk { if case .stateRef(let n) = $0.kind, seen.insert(n).inserted { out.append(n) } }
    return out
}

/// lang-core parser.ts: collectQueryReads (the queries whose results the expressions read).
private func collectQueryReads(_ nodes: [ASTNode?]) -> [String] {
    var seen = Set<String>(), out: [String] = []
    for node in nodes {
        node?.walk { if case .runtimeRef(let n, .query) = $0.kind, seen.insert(n).inserted { out.append(n) } }
    }
    return out
}

/// lang-core parser.ts: findQueryCycles (each loop, members in statement order). Iterative.
private func findQueryCycles(_ queries: [QueryStatementInfo]) -> [[String]] {
    var order: [String: Int] = [:], reads: [String: [String]] = [:]
    for (i, q) in queries.enumerated() { order[q.statementId] = i; reads[q.statementId] = q.waitFor ?? [] }
    var done = Set<String>(), path: [String] = [], cycles: [[String]] = []
    for q in queries where !done.contains(q.statementId) {
        var stack: [(String, Int)] = [(q.statementId, 0)]
        path.append(q.statementId)
        while let (id, next) = stack.last {
            let deps = reads[id]!
            if next < deps.count {
                stack[stack.count - 1].1 += 1
                let dep = deps[next]
                if let at = path.firstIndex(of: dep) { cycles.append(path[at...].sorted { order[$0]! < order[$1]! }) }
                else if reads[dep] != nil && !done.contains(dep) { path.append(dep); stack.append((dep, 0)) }
            } else {
                path.removeLast(); done.insert(id); stack.removeLast()
            }
        }
    }
    return cycles
}

/// lang-core parser.ts: onlyBuiltinFunctions (every call is a built-in function such as @Count).
private func onlyBuiltinFunctions(_ node: ASTNode) -> Bool {
    var ok = true
    node.walk { if let c = $0.call, builtinCalls[c.name]?.kind != .function { ok = false } }
    return ok
}

/// lang-core parser.ts: buildResult.
func buildResult(_ table: StatementView, incomplete: Bool, statementCount: Int, library: Library, partialRef: PartialRef?) -> ParseResult {
    let entry = pickEntry(table, library.rootName)
    let statements = table.specialStatements
    let m = Materializer(syms: table, schema: library.schema, partial: incomplete)
    m.currentStatementId = entry?.id
    for s in statements where s.exceeded {
        m.currentStatementId = s.id
        m.depthFailure()
    }
    m.currentStatementId = entry?.id

    var root: ElementNode? = nil
    var rootExpression: ASTNode? = nil
    if let entry, let s = table[entry.id] {
        let materialized = m.materializeValue(s.expr, depth: 0)
        if let el = elementOf(materialized) {
            root = el.with(statementId: entry.id)
        } else if materialized.isASTNode {
            let ast = ASTNode.fromData(materialized)
            if containsComponent(ast) { rootExpression = ast }
        }
    }

    // extractStatements
    var state = ObjectBuilder()
    var queries: [QueryStatementInfo] = [], mutations: [MutationStatementInfo] = []
    // All state defaults of one parse share one work budget (one size-limit error past it).
    let defaultsBudget = EvaluationBudget()
    for s in statements {
        switch s.kind {
        case .state:
            m.ownState = s.id
            let value = m.materializeValue(s.expr, depth: 0)
            m.ownState = nil
            var memo: [ObjectIdentifier: (value: PropValue, depth: Int)] = [:]
            state.set(s.id, stateDefault(value, state, library: library, materializer: m, budget: defaultsBudget, depth: 0, memo: &memo))
            if let message = defaultsBudget.takeReport() {
                m.errors.append(OpenUIError(source: .parser, code: .sizeLimit, message: message, statementId: s.id))
            }
        case .query:
            let previous = m.currentStatementId
            m.currentStatementId = s.id
            let args = s.expr.call!.args.map { m.materializeExpr($0, scoped: [], depth: 0) }
            m.currentStatementId = previous
            let deps = collectQueryDeps(args.count > 1 ? args[1] : nil)
            let waitFor = collectQueryReads([args.first, args.count > 1 ? args[1] : nil])
            queries.append(QueryStatementInfo(statementId: s.id, toolAST: args.first, argsAST: args.count > 1 ? args[1] : nil,
                                              defaultsAST: args.count > 2 ? args[2] : nil, refreshAST: args.count > 3 ? args[3] : nil,
                                              deps: deps.isEmpty ? nil : deps, waitFor: waitFor.isEmpty ? nil : waitFor, complete: true))
        case .mutation:
            let previous = m.currentStatementId
            m.currentStatementId = s.id
            let args = s.expr.call!.args.map { m.materializeExpr($0, scoped: [], depth: 0) }
            m.currentStatementId = previous
            mutations.append(MutationStatementInfo(statementId: s.id, toolAST: args.first, argsAST: args.count > 1 ? args[1] : nil))
        case .value: break
        }
    }
    for cycle in findQueryCycles(queries) {
        let previous = m.currentStatementId
        m.currentStatementId = cycle[0]
        m.issue("Query", "", .queryCycle(cycle))
        m.currentStatementId = previous
    }
    // Auto-declare: a $name read anywhere but not declared defaults to null.
    for dep in table.stateReads(excluding: partialRef) where state.get(dep) == nil { state.set(dep, .null) }

    m.currentStatementId = entry?.id
    let component = library.rootName ?? ""
    if entry == nil {
        m.issue(component, "", .noRoot(.missing))
    } else if root == nil && rootExpression == nil && !resolvesToComponentCall(table[entry!.id]?.expr, table) {
        m.issue(component, "", .noRoot(.notComponent))
    } else if entry!.fallback {
        m.issue(component, "", .noRoot(root != nil ? .fallback : .missing))
    }
    var orphaned: [String] = []
    if let entry {
        orphaned = table.valueIds.filter { $0 != entry.id && !m.reached.contains($0) }
    }
    return ParseResult(root: root, rootExpression: rootExpression,
                       meta: .init(incomplete: incomplete, unresolved: m.unres, orphaned: orphaned, statementCount: statementCount,
                                   errors: m.errors.map { enrichError($0, library) }),
                       stateDeclarations: state.build(), queryStatements: queries, mutationStatements: mutations,
                       library: library, program: table.statements, shared: m.shared)
}

/// lang-core parser.ts: stateDefault. Evaluated once, in a fresh evaluation context that reads only the
/// defaults declared above; query results read as null; a default calling anything but a
/// built-in function is null. Object data, including AST-shaped literals, stays data (deviation 6).
private func stateDefault(_ value: PropValue, _ declared: ObjectBuilder, library: Library, materializer m: Materializer,
                          budget: EvaluationBudget, depth: Int,
                          memo: inout [ObjectIdentifier: (value: PropValue, depth: Int)]) -> PropValue {
    if depth >= nestingLimit { m.depthFailure(); return .null }
    // A container shared by several places (one statement used many times) is processed once.
    // (A result built deeper, with no cut, holds shallower.)
    if let id = value.containerIdentity, let done = memo[id], depth <= done.depth { return done.value }
    let cuts = m.depthHitCount
    let out = stateDefaultOnce(value, declared, library: library, materializer: m, budget: budget, depth: depth, memo: &memo)
    if let id = value.containerIdentity, cuts == m.depthHitCount { memo[id] = (out, depth) }
    return out
}

private func stateDefaultOnce(_ value: PropValue, _ declared: ObjectBuilder, library: Library, materializer m: Materializer,
                              budget: EvaluationBudget, depth: Int,
                              memo: inout [ObjectIdentifier: (value: PropValue, depth: Int)]) -> PropValue {
    switch value.storage {
    case .expression(let node):
        guard onlyBuiltinFunctions(node) else { return .null }
        let ev = Evaluator(library: library, state: declared.build(), sink: nil, budget: budget)
        ev.referencesAsNull = true
        let result = ev.evaluate(node, depth: depth)
        if ev.hitDepthLimit { m.depthFailure(); return .null }
        // Past the work budget the default is null (the caller reports the limit once).
        if ev.budgetCuts > 0 { return .null }
        return result.isUndefined ? .null : result
    case .array(let a):
        var items: [PropValue]? = nil
        for (i, item) in a.items.enumerated() {
            var next = stateDefault(item, declared, library: library, materializer: m, budget: budget, depth: depth + 1, memo: &memo)
            if next.isUndefined { next = .null }
            if items == nil && !sameValue(next, item) { items = Array(a.items[0..<i]) }
            items?.append(next)
        }
        return items.map { .array($0) } ?? value
    case .object(let o):
        if elementOf(value) != nil { return value }
        var b: ObjectBuilder? = nil
        for (key, item) in o.pairs {
            let next = stateDefault(item, declared, library: library, materializer: m, budget: budget, depth: depth + 1, memo: &memo)
            if sameValue(next, item) { continue }
            if b == nil { b = o.builder() }
            b!.set(key, next)
        }
        return b.map { .object($0.build(o.origin)) } ?? value
    default: return value
    }
}
