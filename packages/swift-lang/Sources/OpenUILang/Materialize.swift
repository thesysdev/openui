// lang-core parser/materialize.ts: materializeValue, materializeExpr, resolveRef, mapCallArgs,
// nameArgs, materializeCall, materializeLazyBuiltin, containsDynamicValue, withStatementId
// (ElementNode.with(statementId:)), withStatement. Per-parse scratch state (lang-core MaterializeCtx).

/// lang-core `MaterializeCtx`, as a per-parse object: nothing in it outlives the parse.
final class Materializer {
    enum Mode { case value, expr }
    /// A memoized lowering: its value, the errors to replay, and the depth units it used (its span).
    struct MemoEntry { let value: PropValue; let replay: [OpenUIError]?; let span: Int }

    let syms: StatementView
    let schema: CompiledSchema
    let partial: Bool
    var errors: [OpenUIError] = []
    /// Unresolved names, each once in first-met order (lang-core lists a name once per occurrence; on a
    /// shared chain that list grows exponentially, so it is a set here, as the verifier compares it).
    private(set) var unres: [String] = []
    private var unresSeen = Set<String>()
    /// The statements being lowered, outermost first (lang-core `visited`), with their positions.
    var visited = [String: Int]()
    var currentStatementId: String?

    /// lang-core withStatement: runs `body` with `id` as the current statement, then restores it.
    func withStatement<T>(_ id: String?, _ body: () -> T) -> T {
        let previous = currentStatementId
        currentStatementId = id
        defer { currentStatementId = previous }
        return body()
    }
    /// The state declaration whose own default text is being lowered: an unknown component called
    /// there belongs to it (deviation 6; lang-core attributes it to the entry).
    var ownState: String?
    /// Statements a reference reached (lang-core deletes them from `unreached`).
    var reached = Set<String>()
    /// Per-pass memo of resolved refs (lang-core `memo`). A result that met a missing name is kept
    /// with `replay`, the errors a fresh lowering would report again; a result that met a cycle or the
    /// depth limit is never kept.
    var memo: [String: MemoEntry] = [:]
    private var replayFrames: [[OpenUIError]] = []
    private var unresolvedPushes = 0
    /// The outermost visit position a cycle reached since the current lowering began. A lowering
    /// depends on the path only when a cycle inside it reached a statement outside it (an ancestor);
    /// a cycle back to itself (`c = c`) gives the same result on every path and is cached.
    private var lowestCycleTarget = Int.max
    /// Depth limits met so far: such a lowering is cached for its entry depth only.
    private var depthHits = 0
    /// Containers and elements a memo hit handed out again (used in several places): evaluation
    /// memoizes only these.
    private(set) var shared = Set<ObjectIdentifier>()
    var depthHitCount: Int { depthHits }
    /// Lowerings that met the depth limit, by name, mode and entry depth (a shared statement deeper
    /// than the budget is lowered once per depth, not once per path).
    private var depthMemo: [String: MemoEntry] = [:]
    /// Statements that already reported the depth limit (one `depth-limit` per statement).
    private var depthReportedFor = Set<String>()
    /// The deepest depth reached so far (for the span of a lowering).
    private var deepest = 0

    init(syms: StatementView, schema: CompiledSchema, partial: Bool) {
        self.syms = syms; self.schema = schema; self.partial = partial
    }

    func issue(_ component: String, _ path: String, _ issue: ValidationIssue) {
        var statement = currentStatementId
        if case .unknownComponent = issue, let own = ownState { statement = own }
        let error = validationError(component, path, issue, statementId: statement)
        errors.append(error)
        if !replayFrames.isEmpty { replayFrames[replayFrames.count - 1].append(error) }
    }

    /// The depth limit: one `depth-limit` error per statement, attributed to it.
    func depthFailure() {
        depthHits += 1
        if depthReportedFor.insert(currentStatementId ?? "").inserted {
            errors.append(.depthLimit(.parser, statementId: currentStatementId))
        }
    }

    var validator: SchemaValidator {
        SchemaValidator(components: schema.components, partial: partial,
                        report: { [unowned self] c, p, i in self.issue(c, p, i) }, depthLimit: { [unowned self] in self.depthFailure() },
                        actions: schema.actions)
    }

    private func isRuntimeCall(_ name: String) -> Bool { schema.callDefs[name] != nil || isReservedCall(name) }

    /// lang-core materialize.ts: resolveRef. The lookup and the bookkeeping live in helpers so the frame
    /// on the recursive path (statement -> statement) stays small.
    func resolveRef(_ name: String, _ mode: Mode, depth: Int) -> PropValue {
        if let done = refShortcut(name, mode, depth: depth) { return done }
        let marks = beginLowering(name, depth: depth)
        let value = lowerStatement(name, mode, depth: depth)
        return endLowering(name, mode, depth: depth, marks, value)
    }

    /// The bookkeeping saved around one lowering.
    struct LoweringMarks { let pushes, cycles, depths, savedDeepest: Int; let previous, previousOwn: String? }

    private func memoKey(_ name: String, _ mode: Mode) -> String { (mode == .value ? "v:" : "e:") + name }

    /// Unresolved names, cycles, Query/Mutation refs and memo hits.
    private func refShortcut(_ name: String, _ mode: Mode, depth: Int) -> PropValue? {
        guard visited[name] == nil, let target = syms[name] else {
            if unresSeen.insert(name).inserted { unres.append(name) }
            unresolvedPushes += 1
            if let at = visited[name] { lowestCycleTarget = min(lowestCycleTarget, at) }
            return mode == .expr ? PropValue(storage: .expression(.ph(name))) : .null
        }
        reached.insert(name)
        if let call = target.expr.call, isReservedCall(call.name) {
            return PropValue(storage: .expression(ASTNode(.runtimeRef(name, call.name == "Mutation" ? .mutation : .query))))
        }
        let key = memoKey(name, mode)
        if let cached = memo[key].flatMap({ depth + $0.span < nestingLimit ? $0 : nil }) ?? depthMemo[key + "@" + String(depth)] {
            if depth + cached.span >= nestingLimit { depthHits += 1 }
            if let c = cached.value.containerObject { shared.insert(ObjectIdentifier(c)) }
            // The hit uses its depth span here too (the enclosing lowering's span includes it).
            deepest = max(deepest, depth + cached.span - 1)
            if let again = cached.replay {
                errors.append(contentsOf: again)
                unresolvedPushes += 1
                if !replayFrames.isEmpty { replayFrames[replayFrames.count - 1].append(contentsOf: again) }
            }
            return cached.value
        }
        if depth >= nestingLimit { depthFailure(); return mode == .expr ? PropValue(storage: .expression(.null)) : .null }
        return nil
    }

    private func beginLowering(_ name: String, depth: Int) -> LoweringMarks {
        let marks = LoweringMarks(pushes: unresolvedPushes, cycles: lowestCycleTarget, depths: depthHits, savedDeepest: deepest,
                                  previous: currentStatementId, previousOwn: ownState)
        currentStatementId = name; ownState = nil
        lowestCycleTarget = Int.max
        visited[name] = visited.count
        replayFrames.append([])
        deepest = depth
        return marks
    }

    private func lowerStatement(_ name: String, _ mode: Mode, depth: Int) -> PropValue {
        let expr = syms[name]!.expr
        if mode == .expr { return PropValue(storage: .expression(materializeExpr(expr, scoped: [], depth: depth + 1))) }
        let value = materializeValue(expr, depth: depth + 1)
        if let el = value.elementValue { return PropValue(storage: .element(el.with(statementId: name))) }
        return value
    }

    /// Restores the bookkeeping and caches the lowering: clean results by name, depth-limited ones by
    /// name and entry depth, cycle-hit ones never.
    private func endLowering(_ name: String, _ mode: Mode, depth: Int, _ marks: LoweringMarks, _ value: PropValue) -> PropValue {
        let position = visited.removeValue(forKey: name)!
        let cycleFree = lowestCycleTarget >= position
        lowestCycleTarget = min(marks.cycles, lowestCycleTarget)
        currentStatementId = marks.previous; ownState = marks.previousOwn
        let span = deepest - depth + 1
        deepest = max(marks.savedDeepest, deepest)
        let again = replayFrames.removeLast()
        let clean = unresolvedPushes == marks.pushes
        if cycleFree {
            let key = memoKey(name, mode)
            let entry = MemoEntry(value: value, replay: clean ? nil : again, span: depthHits == marks.depths ? span : nestingLimit)
            if depthHits == marks.depths { memo[key] = entry } else { depthMemo[key + "@" + String(depth)] = entry }
        }
        // A cached child (clean, or limited at this depth) replays only what its entry holds.
        if !(clean && cycleFree), !replayFrames.isEmpty { replayFrames[replayFrames.count - 1].append(contentsOf: again) }
        return value
    }

    /// lang-core materialize.ts: materializeValue. Literals become plain values, catalog components
    /// elements, runtime expressions stay AST. The recursive path (this function, `materializeArray`,
    /// `materializeComponent`) keeps small frames; per-argument and per-component work that does not
    /// recurse is in `validateProp` and `buildElement`.
    func materializeValue(_ node: ASTNode, depth: Int) -> PropValue {
        if depth >= nestingLimit { depthFailure(); return .null }
        if depth > deepest { deepest = depth }
        switch node.tag {
        case .ref, .str, .num, .bool, .value: return materializeLeaf(node, depth: depth)
        case .null, .ph: return .null
        case .arr: return materializeArray(node, depth: depth)
        case .obj: return materializeObject(node, depth: depth)
        case .comp: return materializeComponent(node, depth: depth)
        default: return PropValue(storage: .expression(materializeExpr(node, scoped: [], depth: depth + 1)))
        }
    }

    private func materializeLeaf(_ node: ASTNode, depth: Int) -> PropValue {
        switch node.kind {
        case .ref(let n): return resolveRef(n, .value, depth: depth)
        case .str(let s): return .text(s)
        case .num(let n): return .number(n)
        case .bool(let b): return .bool(b)
        case .value(let v): return v
        default: return .null
        }
    }

    private func materializeArray(_ node: ASTNode, depth: Int) -> PropValue {
        guard case .arr(let els) = node.kind else { return .null }
        var items: [PropValue] = []
        for e in els where e.tag != .ph {
            let v = materializeValue(e, depth: depth + 1)
            if v.isNull && (e.tag == .comp || e.tag == .ref) { continue }
            items.append(v)
        }
        return .array(items)
    }

    private func materializeObject(_ node: ASTNode, depth: Int) -> PropValue {
        guard case .obj(let entries) = node.kind else { return .null }
        var b = ObjectBuilder()
        for (k, e) in entries {
            let v = materializeValue(e, depth: depth + 1)
            if k == "__proto__" { continue } // never an own key (deviation 1)
            b.set(k, v)
        }
        return .object(b.build())
    }

    private func materializeComponent(_ node: ASTNode, depth: Int) -> PropValue {
        let c = node.call!
        if let early = componentPrecheck(c, depth: depth) { return early }
        guard let params = schema.components[c.name] else { return .null }
        var build = ComponentBuild(params: params)
        for i in 0..<min(params.count, c.args.count) {
            let value = materializeValue(c.args[i], depth: depth + 1)
            validateProp(&build, i, value, c.name, depth: depth + 1)
        }
        return buildElement(c, build)
    }

    /// The non-component cases of a call in value position (function, step, reserved, unknown).
    private func componentPrecheck(_ c: CallNode, depth: Int) -> PropValue? {
        let name = c.name
        if c.isFunctionCall && !isRuntimeCall(name) { issue(name, "", .unknownFunction); return .null }
        if isReservedCall(name) { issue(name, "", .inlineReserved); return .null }
        if isRuntimeCall(name) {
            if let lazy = materializeLazyBuiltin(c, scoped: [], depth: depth) { return PropValue(storage: .expression(lazy)) }
            return PropValue(storage: .expression(materializeCall(c, scoped: [], depth: depth)))
        }
        if schema.components[name] == nil {
            issue(name, "", .unknownComponent(available: schema.componentOrder))
            return .null
        }
        return nil
    }

    /// A catalog component's props while its args are lowered one by one.
    struct ComponentBuild {
        let params: [ParamDef]
        var props = ObjectBuilder()
        var dropComponent = false
    }

    /// lang-core materialize.ts (catalog branch): one arg's value, validated right after it is lowered,
    /// so issues come in lang-core's order.
    private func validateProp(_ build: inout ComponentBuild, _ i: Int, _ value: PropValue, _ name: String, depth: Int) {
        let param = build.params[i]
        build.props.set(param.name, value)
        guard let s = param.schema, !s.isUndefined else { return }
        var next = validator.validate(value, s, name, "/" + param.name, depth: depth)
        if case .invalid = next {
            next = resolveInvalidValue(required: param.required, defaultValue: param.defaultValue)
            switch next {
            case .invalid: build.dropComponent = true
            case .value(let x): if x.isUndefined { build.props.remove(param.name) }
            }
        }
        if case .value(let x) = next, !x.isUndefined { build.props.set(param.name, x) }
    }

    /// The rest of the catalog branch: excess args, required props, the element (or null).
    private func buildElement(_ c: CallNode, _ build: ComponentBuild) -> PropValue {
        let name = c.name, params = build.params
        var props = build.props
        if c.args.count > params.count { issue(name, "", .excessArgs(declared: params.count, got: c.args.count)) }
        var stillInvalid: [ParamDef] = []
        for p in params where p.required {
            if let current = props.get(p.name), !current.isNull { continue }
            if let d = p.defaultValue { props.set(p.name, d) } else { stillInvalid.append(p) }
        }
        if !stillInvalid.isEmpty {
            let signature = buildParamsSignature(name, params)
            for p in stillInvalid {
                issue(name, "/" + p.name, props.get(p.name) != nil ? .nullRequired(signature: signature) : .missingRequired(signature: signature))
            }
            return .null
        }
        if build.dropComponent { return .null }
        let built = props.build()
        let dynamic = built.values.contains(where: containsDynamicValue)
        return PropValue(storage: .element(ElementNode(typeName: name, props: built, statementId: nil, componentId: c.componentId,
                                                       partial: partial, hasDynamicProps: dynamic)))
    }

    /// lang-core materialize.ts: materializeExpr / materializeExprInternal. Resolves refs and maps
    /// catalog component args; the structure stays AST for the evaluator.
    func materializeExpr(_ node: ASTNode, scoped: Set<String>, depth: Int) -> ASTNode {
        if depth >= nestingLimit { depthFailure(); return .null }
        if depth > deepest { deepest = depth }
        switch node.tag {
        case .ref: return materializeExprRef(node, scoped: scoped, depth: depth)
        case .comp: return materializeExprCall(node, node.call!, scoped: scoped, depth: depth)
        case .binOp: return materializeExprBinary(node, scoped: scoped, depth: depth + 1)
        case .member: return materializeExprMember(node, scoped: scoped, depth: depth + 1)
        case .index: return materializeExprIndex(node, scoped: scoped, depth: depth + 1)
        case .unaryOp: return materializeExprUnary(node, scoped: scoped, depth: depth + 1)
        case .arr: return materializeExprArray(node, scoped: scoped, depth: depth + 1)
        case .obj: return materializeExprObject(node, scoped: scoped, depth: depth + 1)
        case .ternary: return materializeExprTernary(node, scoped: scoped, depth: depth + 1)
        case .assign: return materializeExprAssign(node, scoped: scoped, depth: depth + 1)
        default: return node
        }
    }

    private func materializeExprRef(_ node: ASTNode, scoped: Set<String>, depth: Int) -> ASTNode {
        guard case .ref(let n) = node.kind else { return node }
        if scoped.contains(n) { return node }
        if case .expression(let x) = resolveRef(n, .expr, depth: depth).storage { return x }
        return .null
    }

    private func materializeExprBinary(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .binOp(let op, let l, let r) = node.kind else { return node }
        return ASTNode(.binOp(op, materializeExpr(l, scoped: scoped, depth: d), materializeExpr(r, scoped: scoped, depth: d)))
    }
    private func materializeExprMember(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .member(let o, let f) = node.kind else { return node }
        return ASTNode(.member(materializeExpr(o, scoped: scoped, depth: d), f))
    }
    private func materializeExprIndex(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .index(let o, let i) = node.kind else { return node }
        return ASTNode(.index(materializeExpr(o, scoped: scoped, depth: d), materializeExpr(i, scoped: scoped, depth: d)))
    }
    private func materializeExprUnary(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .unaryOp(let op, let o) = node.kind else { return node }
        return ASTNode(.unaryOp(op, materializeExpr(o, scoped: scoped, depth: d)))
    }

    private func materializeExprArray(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .arr(let els) = node.kind else { return node }
        var out: [ASTNode] = []
        for e in els { out.append(materializeExpr(e, scoped: scoped, depth: d)) }
        return ASTNode(.arr(out))
    }
    private func materializeExprObject(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .obj(let entries) = node.kind else { return node }
        var out: [(String, ASTNode)] = []
        for (k, e) in entries { out.append((k, materializeExpr(e, scoped: scoped, depth: d))) }
        return ASTNode(.obj(out))
    }

    private func materializeExprTernary(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .ternary(let c, let t, let e) = node.kind else { return node }
        let cond = materializeExpr(c, scoped: scoped, depth: d)
        let then = materializeExpr(t, scoped: scoped, depth: d)
        return ASTNode(.ternary(cond, then, materializeExpr(e, scoped: scoped, depth: d)))
    }
    private func materializeExprAssign(_ node: ASTNode, scoped: Set<String>, depth d: Int) -> ASTNode {
        guard case .assign(let t, let v) = node.kind else { return node }
        return ASTNode(.assign(t, materializeExpr(v, scoped: scoped, depth: d)))
    }

    private func materializeExprCall(_ node: ASTNode, _ c: CallNode, scoped: Set<String>, depth: Int) -> ASTNode {
        if c.isFunctionCall && !isRuntimeCall(c.name) { issue(c.name, "", .unknownFunction); return .null }
        if let lazy = materializeLazyBuiltin(c, scoped: scoped, depth: depth) { return lazy }
        if isRuntimeCall(c.name) { return materializeCall(c, scoped: scoped, depth: depth) }
        let args = c.args.map { materializeExpr($0, scoped: scoped, depth: depth + 1) }
        if let params = schema.components[c.name] {
            let mapped = Array(zip(params.map { $0.name }, args))
            return ASTNode(.comp(c.with(args: args, mappedProps: mapped)))
        }
        issue(c.name, "", .unknownComponent(available: schema.componentOrder))
        return ASTNode(.comp(c.with(args: args, mappedProps: nil)))
    }

    /// lang-core materialize.ts: materializeLazyBuiltin (`@Each`: the loop variable is in scope in
    /// the template; the declaration arg itself is kept).
    private func materializeLazyBuiltin(_ c: CallNode, scoped: Set<String>, depth: Int) -> ASTNode? {
        guard let def = schema.callDefs[c.name], def.kind == .function, def.lazy, c.args.count >= 3 else { return nil }
        let varName: String?
        switch c.args[1].kind {
        case .ref(let n): varName = n
        case .str(let s): varName = s.string
        default: varName = nil
        }
        guard let name = varName, !name.isEmpty else { return nil }
        var next = scoped
        next.insert(name)
        let args = c.args.enumerated().map { $0.offset == 1 ? $0.element : materializeExpr($0.element, scoped: next, depth: depth + 1) }
        return ASTNode(.comp(c.with(args: args, mappedProps: nil)))
    }

    /// lang-core materialize.ts: materializeCall (`@Percent(3, total)` -> mappedProps).
    private func materializeCall(_ c: CallNode, scoped: Set<String>, depth: Int) -> ASTNode {
        let args = c.args.map { materializeExpr($0, scoped: scoped, depth: depth + 1) }
        guard let def = schema.callDefs[c.name], !def.lazy else { return ASTNode(.comp(c.with(args: args, mappedProps: nil))) }
        let mapped = def.builtin ? nameArgs(args, def.params) : mapCallArgs(c.name, args, def, depth: depth + 1)
        if let mapped { return ASTNode(.comp(c.with(args: args, mappedProps: mapped))) }
        // An invalid action step is an empty plan, a no-op.
        if def.kind == .action { return ASTNode(.comp(CallNode(name: "Action", args: [ASTNode(.arr([]))]))) }
        return .null
    }

    /// lang-core materialize.ts: mapCallArgs (literal args are validated at parse time).
    private func mapCallArgs(_ name: String, _ args: [ASTNode], _ def: CallDef, depth: Int) -> [(String, ASTNode)]? {
        let params = def.params
        if args.count > params.count { issue(name, "", .excessArgs(declared: params.count, got: args.count)) }
        var mapped = nameArgs(args, params)
        var invalid = false
        let errorsBefore = errors.count
        // A function's or action's literal arguments, not a component's props.
        var v = validator
        v.target = .literalArgument
        for p in params {
            let index = mapped.firstIndex { $0.0 == p.name }
            let arg = index.map { mapped[$0].1 }
            let literal: PropValue
            if let arg {
                guard let lit = literalValue(arg, depth: depth) else { continue }
                literal = lit
            } else { literal = .undefined }
            if literal.isNullish {
                if !p.required || p.defaultValue != nil { continue }
                let signature = buildParamsSignature(name, params)
                issue(name, "/" + p.name, arg != nil ? .nullRequired(signature: signature) : .missingRequired(signature: signature))
                invalid = true
                continue
            }
            var next = v.validate(literal, p.schema, name, "/" + p.name, depth: depth)
            if case .invalid = next { next = resolveInvalidValue(required: p.required, defaultValue: p.defaultValue) }
            switch next {
            case .invalid: invalid = true
            case .value(let x):
                if x.isUndefined { if let i = index { mapped.remove(at: i) } }
                else if !sameValue(x, literal) {
                    let lit = toLiteralAST(x, depth: depth)
                    if let i = index { mapped[i].1 = lit } else { mapped.append((p.name, lit)) }
                }
            }
        }
        if def.kind == .action && errors.count > errorsBefore { invalid = true }
        return invalid ? nil : mapped
    }
}

/// lang-core materialize.ts: nameArgs (`[Num 1, Ref x]` with params `[a, b]` -> `{a, b}`).
func nameArgs(_ args: [ASTNode], _ params: [ParamDef]) -> [(String, ASTNode)] {
    var out: [(String, ASTNode)] = []
    for i in 0..<min(params.count, args.count) {
        if let at = out.firstIndex(where: { $0.0 == params[i].name }) { out[at].1 = args[i] } else { out.append((params[i].name, args[i])) }
    }
    return out
}

/// lang-core materialize.ts: containsDynamicValue (AST nodes, plans or `{steps: [...]}` data
/// anywhere inside). Iterative.
func containsDynamicValue(_ value: PropValue) -> Bool {
    var work = [value]
    var seen = Set<ObjectIdentifier>()
    while let v = work.popLast() {
        // A shared container (a statement used many times) is checked once.
        if let id = v.containerIdentity, !seen.insert(id).inserted { continue }
        if v.isASTNode { return true }
        switch v.storage {
        case .array(let a): work.append(contentsOf: a.items)
        case .element(let e): if e.hasDynamicProps { return true }
        case .plan, .binding, .expression: return true
        case .object(let o):
            if let el = elementOf(v) { if el.hasDynamicProps { return true }; continue }
            if o.get("steps")?.arrayValue != nil { return true }
            work.append(contentsOf: o.values)
        default: break
        }
    }
    return false
}
