import Foundation

// lang-core runtime/evaluator.ts: EvaluationContext, evaluate, evaluateLazyBuiltin, substituteRef,
// evaluateActionCall, evaluateLazyStep, flattenPlans, ownSteps, callFunction, callArgs, checkValue,
// missesRequired, evaluateArgs, isReactiveAssign, isActionPlan (stripReactiveAssign is in
// StateField.swift).

/// lang-core `EvaluationContext`: the request-scoped inputs of one evaluation. The functions and
/// actions are the `Library`'s (one registry). `state` is what lang-core's `getState` reads: pass
/// the store snapshot as the host's getState would return it (a renderer that stores form fields as
/// `{value, componentType}` unwraps them first, as react-lang's getState does; lang-core itself
/// does not unwrap).
public struct EvaluationContext: Sendable {
    /// `getState`: `$name` values (a missing name reads as null).
    public var state: PropObject
    /// `resolveRef` for queries: results by statement id. A query without one reads its defaults.
    public var queryResults: [String: PropValue]
    /// `resolveRef` for mutations: results by statement id. A mutation without one reads as idle.
    public var mutationResults: [String: MutationResult]
    /// `reportError`: runtime diagnostics, called synchronously in evaluation order on the caller's thread.
    public var reportError: @Sendable (OpenUIError) -> Void

    public init(state: PropObject = .empty, queryResults: [String: PropValue] = [:],
                mutationResults: [String: MutationResult] = [:], reportError: @escaping @Sendable (OpenUIError) -> Void = { _ in }) {
        self.state = state; self.queryResults = queryResults; self.mutationResults = mutationResults; self.reportError = reportError
    }
}

/// Per-evaluation scratch state (nothing in it is shared or kept).
final class Evaluator {
    let library: Library
    let state: PropObject
    var extraScope: [String: PropValue] = [:]
    var queries: [String: QueryStatementInfo] = [:]
    /// The parse result's shared values: only these are worth memoizing.
    var shared = Set<ObjectIdentifier>()
    var mutations = Set<String>()
    var queryResults: [String: PropValue] = [:]
    var mutationResults: [String: MutationResult] = [:]
    /// State defaults: every reference reads as null.
    var referencesAsNull = false
    /// lang-core `reportError(message)`: set per element by `evaluateElementProps`.
    var report: ((String) -> Void)?
    /// Structured runtime diagnostics (depth limit, no-root).
    let sink: ((OpenUIError) -> Void)?
    var hitDepthLimit = false
    /// A JavaScript exception ended the current prop's evaluation (lang-core's try/catch in
    /// evaluateElementProps): the message, until the prop is reported.
    var aborted: String?
    private var depthFailures = 0
    /// Reports, depth failures and budget cuts so far (a memoized result must not hide any).
    private(set) var marksNow = 0
    /// The work and string budget this evaluation draws from (shared by the calls of one pass).
    let budget: EvaluationBudget
    /// Charges refused by the spent budget (a memoized result must not hide a cut).
    private(set) var budgetCuts = 0
    /// Scalar results of shared subexpressions that reported nothing, by node identity (the node is
    /// kept alive with its entry). A shared statement read many times is evaluated once.
    private var scalarMemo: [ObjectIdentifier: (node: ASTNode, value: PropValue, depth: Int)] = [:]
    /// Whether this evaluation pass of the current prop already reported the depth limit.
    var depthReported = false
    /// The element whose prop is being evaluated (for the depth-limit attribution).
    var depthElement: ElementNode?
    private var queryStack = Set<String>()
    var currentStatementId: String?

    init(library: Library, state: PropObject, sink: ((OpenUIError) -> Void)?, budget: EvaluationBudget = EvaluationBudget()) {
        self.library = library; self.state = state; self.sink = sink; self.budget = budget
    }

    convenience init(_ result: ParseResult, _ ctx: EvaluationContext, budget: EvaluationBudget? = nil) {
        let sink = ctx.reportError
        self.init(library: result.library, state: ctx.state, sink: { sink($0) }, budget: budget ?? result.passBudget.current)
        for q in result.queryStatements { queries[q.statementId] = q }
        for m in result.mutationStatements { mutations.insert(m.statementId) }
        queryResults = ctx.queryResults
        mutationResults = ctx.mutationResults
        shared = result.shared
    }

    /// The depth limit: reported once per evaluation; the deeper part is null.
    func depthFailure() -> PropValue {
        hitDepthLimit = true
        depthFailures += 1
        marksNow += 1
        if !depthReported {
            depthReported = true
            sink?(.depthLimit(.runtime, statementId: depthElement.map { $0.statementId } ?? currentStatementId, component: depthElement?.typeName))
        }
        return .null
    }

    /// Charges `n` steps of work; false once the budget is spent (the caller returns null).
    @inline(__always) func charge(_ n: Int = 1) -> Bool {
        if budget.work(n) { return true }
        budgetSpent()
        return false
    }

    /// The budget refused a charge: the first time per budget, one `size-limit` error (state defaults,
    /// which have no sink, report it from the parser).
    func budgetSpent() {
        budgetCuts &+= 1
        marksNow += 1
        guard let sink, let message = budget.takeReport() else { return }
        sink(OpenUIError(source: .runtime, code: .sizeLimit, message: message,
                         statementId: depthElement.map { $0.statementId } ?? currentStatementId, component: depthElement?.typeName,
                         hint: "Show fewer items, or page the data with a Query"))
    }

    /// A stored value read at `depth` counts its own height, so everything built from it stays within the budget.
    @inline(__always) func embed(_ v: PropValue, depth: Int) -> PropValue {
        let h = v.height
        if h > 0 && depth + h >= nestingLimit { return depthFailure() }
        return v
    }

    func getState(_ name: String) -> PropValue {
        guard let v = state.get(name), !v.isNullish else { return .null }
        return v
    }

    /// lang-core `resolveRef`: a query's result (or its defaults), a mutation's result (or idle).
    func resolveRef(_ name: String, depth: Int) -> PropValue {
        if referencesAsNull { return .null }
        if let q = queries[name] {
            if let r = queryResults[name] { return r }
            guard let defaults = q.defaultsAST else { return .null }
            if queryStack.contains(name) {
                // lang-core recurses until the JavaScript stack overflows; the RangeError ends the prop.
                aborted = "Maximum call stack size exceeded"
                marksNow += 1
                return .null
            }
            queryStack.insert(name)
            let saved = extraScope
            extraScope = [:]
            let v = evaluate(defaults, depth: depth + 1)
            extraScope = saved
            queryStack.remove(name)
            return v
        }
        if mutations.contains(name) { return (mutationResults[name] ?? .idle).value }
        return .null
    }

    /// lang-core `reportError(message)`, counted so memoized results never hide a report.
    func reportError(_ message: String) {
        marksNow += 1
        report?(message)
    }

    /// lang-core evaluator.ts: evaluate. Each node kind is evaluated in its own small function so a
    /// level of nesting costs three small frames in unoptimized builds.
    func evaluate(_ node: ASTNode, depth: Int, schemaContext: Bool = false) -> PropValue {
        if aborted != nil { return .null }
        guard charge() else { return .null }
        if depth >= nestingLimit { return depthFailure() }
        switch node.tag {
        case .binOp, .ternary, .member, .index, .unaryOp, .comp:
            // A compound node's scalar result is memoized by identity when evaluating it reported nothing.
            if let hit = memoHit(node, depth) { return hit }
            let marks = marksNow
            let v = evaluateCompound(node, depth, schemaContext)
            if marks == marksNow { memoStore(node, depth, v) }
            return v
        case .arr: return evaluateArray(node, depth)
        case .obj: return evaluateObject(node, depth)
        default: return evaluateLeaf(node, depth)
        }
    }

    private var memoUsable: Bool { extraScope.isEmpty && queryStack.isEmpty }


    /// Prop results of shared plain containers, by (container, bindable, recursion).
    private var propMemo: [PropMemoKey: (container: AnyObject, value: PropValue, depth: Int)] = [:]
    struct PropMemoKey: Hashable { let id: ObjectIdentifier; let reactive: Bool; let tree: Bool }

    func propMemoHit(_ v: PropValue, _ reactive: Bool, _ recursion: Recursion, _ depth: Int) -> PropValue? {
        guard let id = v.containerIdentity, queryStack.isEmpty,
              let hit = propMemo[PropMemoKey(id: id, reactive: reactive, tree: recursion == .tree)], depth <= hit.depth else { return nil }
        return hit.value
    }

    private var elementMemo: [PropMemoKey: (element: ElementNode, result: ElementNode, depth: Int)] = [:]

    func isShared(_ o: AnyObject) -> Bool { !shared.isEmpty && shared.contains(ObjectIdentifier(o)) }

    func elementMemoHit(_ el: ElementNode, tree: Bool, depth: Int) -> ElementNode? {
        guard extraScope.isEmpty, queryStack.isEmpty,
              let hit = elementMemo[PropMemoKey(id: ObjectIdentifier(el), reactive: false, tree: tree)], depth <= hit.depth else { return nil }
        return hit.result
    }

    func elementMemoStore(_ el: ElementNode, tree: Bool, depth: Int, _ result: ElementNode) {
        guard extraScope.isEmpty, queryStack.isEmpty else { return }
        elementMemo[PropMemoKey(id: ObjectIdentifier(el), reactive: false, tree: tree)] = (el, result, depth)
    }

    func propMemoStore(_ v: PropValue, _ reactive: Bool, _ recursion: Recursion, _ depth: Int, _ result: PropValue) {
        guard queryStack.isEmpty, let container = v.containerObject else { return }
        propMemo[PropMemoKey(id: ObjectIdentifier(container), reactive: reactive, tree: recursion == .tree)] = (container, result, depth)
    }

    /// A result computed at some depth holds at that depth or shallower (deeper, the budget may cut it).
    private func memoHit(_ node: ASTNode, _ depth: Int) -> PropValue? {
        guard memoUsable, let hit = scalarMemo[ObjectIdentifier(node)], depth <= hit.depth else { return nil }
        return hit.value
    }

    private func memoStore(_ node: ASTNode, _ depth: Int, _ v: PropValue) {
        if memoUsable && v.isScalar { scalarMemo[ObjectIdentifier(node)] = (node, v, depth) }
    }

    private func evaluateCompound(_ node: ASTNode, _ depth: Int, _ schemaContext: Bool) -> PropValue {
        switch node.tag {
        case .binOp: return evaluateBinary(node, depth)
        case .ternary: return evaluateTernary(node, depth)
        case .member: return evaluateMember(node, depth)
        case .index: return evaluateIndex(node, depth)
        case .unaryOp: return evaluateUnary(node, depth)
        default: return evaluateCall(node.call!, depth: depth + 1, schemaContext: schemaContext)
        }
    }

    private func evaluateLeaf(_ node: ASTNode, _ depth: Int) -> PropValue {
        switch node.kind {
        case .str(let s): return .text(s)
        case .num(let n): return .number(n)
        case .bool(let b): return .bool(b)
        case .stateRef(let n):
            if let x = extraScope[n], !x.isNullish { return embed(x, depth: depth) }
            return embed(getState(n), depth: depth)
        case .ref(let n), .runtimeRef(let n, _): return embed(resolveRef(n, depth: depth), depth: depth)
        case .assign(let t, let v): return PropValue(storage: .binding(ReactiveAssign(target: t, expr: v)))
        case .value(let v): return embed(v, depth: depth)
        default: return .null
        }
    }

    private func evaluateTernary(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .ternary(let c, let t, let e) = node.kind else { return .null }
        return evaluate(evaluate(c, depth: depth + 1).truthy ? t : e, depth: depth + 1)
    }

    private func evaluateArray(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .arr(let els) = node.kind else { return .null }
        var items: [PropValue] = []
        items.reserveCapacity(els.count)
        for e in els { items.append(evaluate(e, depth: depth + 1)) }
        return .array(items, fixedPositions: true)
    }

    /// `Object.fromEntries`: a literal `__proto__` key is evaluated and dropped (own keys only).
    private func evaluateObject(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .obj(let entries) = node.kind else { return .null }
        var b = ObjectBuilder()
        for (k, e) in entries {
            let v = evaluate(e, depth: depth + 1)
            if k != "__proto__" { b.set(k, v) }
        }
        return .object(b.build())
    }

    private func evaluateBinary(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .binOp(let op, let l, let r) = node.kind else { return .null }
        let left = evaluate(l, depth: depth + 1)
        if op == "&&" || op == "||" { return (op == "&&") == left.truthy ? evaluate(r, depth: depth + 1) : left }
        return binaryOperation(op, left, evaluate(r, depth: depth + 1))
    }

    private func binaryOperation(_ op: String, _ left: PropValue, _ right: PropValue) -> PropValue {
        switch op {
        case "+":
            if left.stringValue != nil || right.stringValue != nil {
                guard let sa = left.isNullish ? LangText.empty : left.jsString(limit: maxStringUnits),
                      let sb = right.isNullish ? LangText.empty : right.jsString(limit: maxStringUnits) else {
                    aborted = "Invalid string length"; marksNow += 1; return .null
                }
                let a = sa.utf16, b = sb.utf16
                // Past the size limit `+` fails the prop as V8's RangeError does past its own limit (V8 allows
                // 2^29 units; 2^24 keeps a doubling chain from allocating gigabytes on a phone).
                if a.count + b.count > maxStringUnits { aborted = "Invalid string length"; marksNow += 1; return .null }
                guard budget.built(a.count + b.count) else { budgetSpent(); return .null }
                return .text(LangText(utf16: a + b))
            }
            return .number(toNumber(left) + toNumber(right))
        case "-": return .number(toNumber(left) - toNumber(right))
        case "*": return .number(toNumber(left) * toNumber(right))
        case "/": let d = toNumber(right); return .number(d == 0 ? 0 : toNumber(left) / d)
        case "%": let d = toNumber(right); return .number(d == 0 ? 0 : toNumber(left).truncatingRemainder(dividingBy: d))
        case "==": return .bool(left.looseEquals(right))
        case "!=": return .bool(!left.looseEquals(right))
        case ">": return .bool(toNumber(left) > toNumber(right))
        case "<": return .bool(toNumber(left) < toNumber(right))
        case ">=": return .bool(toNumber(left) >= toNumber(right))
        case "<=": return .bool(toNumber(left) <= toNumber(right))
        default: return .null
        }
    }

    private func evaluateUnary(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .unaryOp(let op, let o) = node.kind else { return .null }
        if op == "!" { return .bool(!evaluate(o, depth: depth + 1).truthy) }
        if op == "-" { return .number(-toNumber(evaluate(o, depth: depth + 1))) }
        return .null
    }

    /// Member access; an array plucks the field from every item (`length` is its count).
    private func evaluateMember(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .member(let o, let field) = node.kind else { return .null }
        let obj = evaluate(o, depth: depth + 1)
        if obj.isNullish { return .null }
        if let a = obj.arrayValue {
            if field == "length" { return .number(Double(a.items.count)) }
            guard charge(a.items.count) else { return .null }
            return .array(a.items.map { item in
                if item.isNullish { return .null }
                let v = readProperty(item, field)
                return v.isNullish ? .null : v
            })
        }
        return readProperty(obj, field)
    }

    private func evaluateIndex(_ node: ASTNode, _ depth: Int) -> PropValue {
        guard case .index(let o, let i) = node.kind else { return .null }
        let obj = evaluate(o, depth: depth + 1)
        let idx = evaluate(i, depth: depth + 1)
        if obj.isNullish || idx.isNullish { return .null }
        if let a = obj.arrayValue { return arrayItem(a, toNumber(idx)) }
        return readProperty(obj, idx.jsString().string)
    }

    // MARK: calls

    private func evaluateCall(_ c: CallNode, depth: Int, schemaContext: Bool) -> PropValue {
        if depth >= nestingLimit { return depthFailure() }
        if let def = builtinCalls[c.name], def.kind == .function {
            if def.lazy { return evaluateEach(c, depth: depth, schemaContext: schemaContext) }
            let args = evaluateArgs(c, def.params, depth: depth)
            // Each array argument is walked once (elementwise charges its nested lists).
            for v in args.values { if let a = v.arrayValue, !charge(a.items.count) { return .null } }
            return embed(callBuiltinFunction(c.name, args, depth: depth, charge: { [unowned self] in self.charge($0) }), depth: depth)
        }
        if isStep(c.name) { return evaluateActionCall(c, depth: depth) }
        if let def = library.schema.functions[c.name] { return callFunction(c, def, depth: depth) }
        if let def = library.schema.actions[c.name] { return customAction(c, def, depth: depth) }
        if let mapped = c.mappedProps { return evaluateComponent(c, mapped, depth: depth, schemaContext: schemaContext) }
        return .null
    }

    /// lang-core evaluator.ts: evaluateArgs (named by mappedProps, else by position).
    func evaluateArgs(_ c: CallNode, _ params: [ParamDef], depth: Int) -> [String: PropValue] {
        var args: [String: PropValue] = [:]
        for (k, n) in c.mappedProps ?? nameArgs(c.args, params) { args[k] = evaluate(n, depth: depth + 1) }
        return args
    }

    /// lang-core evaluator.ts: callArgs (an explicit null for an optional param is omitted).
    private func callArgs(_ c: CallNode, _ def: CallDef, depth: Int) -> PropObject {
        let named = c.mappedProps ?? nameArgs(c.args, def.params)
        var b = ObjectBuilder()
        for (k, n) in named {
            let v = evaluate(n, depth: depth + 1)
            if case .null = v.storage, !def.required.contains(k) { continue }
            b.set(k, v)
        }
        return b.build()
    }

    /// lang-core evaluator.ts: missesRequired (a required arg is null with no default).
    private func missesRequired(_ args: PropObject, _ def: CallDef) -> Bool {
        let properties = def.schema?.get("properties")?.objectValue
        return def.required.contains { key in (args.get(key)?.isNullish ?? true) && schemaDefaultValue(properties?.get(key)) == nil }
    }

    /// lang-core evaluator.ts: checkValue (each issue reported as `@Name: <message>`).
    private func checkValue(_ value: PropValue, _ schema: PropValue?, _ name: String, _ path: String, strict: Bool, depth: Int) -> Checked {
        var messages: [String] = []
        let validator = SchemaValidator(components: library.schema.components, partial: false,
                                        report: { c, p, issue in messages.append(validationMessage(c, p, issue)) },
                                        depthLimit: { [unowned self] in _ = self.depthFailure() }, target: .argument)
        let checked = validator.validate(value, schema, name, path, depth: depth)
        for m in messages { reportError("@\(name): \(m)") }
        return strict && !messages.isEmpty ? .invalid : checked
    }

    /// lang-core evaluator.ts: callFunction. A function the host did not register is a runtime error.
    private func callFunction(_ c: CallNode, _ def: CallDef, depth: Int) -> PropValue {
        let raw = callArgs(c, def, depth: depth)
        if missesRequired(raw, def) { return .null }
        guard case .value(let checked) = checkValue(.object(raw), def.schema.map { .object($0) }, c.name, "", strict: false, depth: depth) else { return .null }
        guard let implementation = library.storage.implementations[c.name] else {
            reportError("@\(c.name): no implementation registered")
            return .null
        }
        let result: PropValue
        do { result = try implementation.body(checked.objectValue ?? .empty) }
        catch { reportError("@\(c.name) threw: \(errorMessage(error))"); return .null }
        let stored = embed(result, depth: depth)
        guard let returns = def.returns else { return stored }
        guard case .value(let out) = checkValue(stored, returns, c.name, "/returns", strict: false, depth: depth) else { return .null }
        return out.isUndefined ? .null : out
    }

    /// Custom actions: a one-step plan; any invalid arg gives an empty plan, a no-op.
    private func customAction(_ c: CallNode, _ def: CallDef, depth: Int) -> PropValue {
        let args = callArgs(c, def, depth: depth)
        if missesRequired(args, def) { return .plan([]) }
        guard case .value(let params) = checkValue(.object(args), def.schema.map { .object($0) }, c.name, "", strict: true, depth: depth) else { return .plan([]) }
        return .plan([.custom(name: c.name, params: params.objectValue ?? args)])
    }

    /// A catalog component inside an expression (it has mappedProps).
    private func evaluateComponent(_ c: CallNode, _ mapped: [(String, ASTNode)], depth: Int, schemaContext: Bool) -> PropValue {
        var props = ObjectBuilder()
        for (key, val) in mapped {
            if case .stateRef(let n) = val.kind {
                if schemaContext && library.isBindable(component: c.name, prop: key) {
                    props.set(key, PropValue(storage: .binding(ReactiveAssign(target: n, expr: ASTNode(.stateRef("$value"))))))
                } else {
                    props.set(key, schemaContext ? embed(getState(n), depth: depth) : PropValue(storage: .expression(val)))
                }
            } else {
                props.set(key, evaluate(val, depth: depth + 1, schemaContext: schemaContext))
            }
        }
        if schemaContext {
            for (key, value) in props.keys.map({ ($0, props.get($0)!) }) {
                if let el = elementOf(value) { props.set(key, .element(evaluateElementInline(el, depth: depth + 1))) }
                else if let a = value.arrayValue {
                    let items = a.items.map { item in elementOf(item).map { PropValue.element(evaluateElementInline($0, depth: depth + 1)) } ?? item }
                    props.set(key, .array(items, fixedPositions: a.fixedPositions))
                }
            }
        }
        return .element(ElementNode(typeName: c.name, props: props.build(), statementId: nil, componentId: c.componentId,
                                    partial: false, hasDynamicProps: true))
    }

    // MARK: Each

    /// lang-core evaluator.ts: evaluateLazyBuiltin (`@Each`): the template evaluated once per item,
    /// with the loop variable substituted (as the item itself, keeping its identity).
    private func evaluateEach(_ c: CallNode, depth: Int, schemaContext: Bool) -> PropValue {
        guard c.args.count >= 3 else { return .array([]) }
        guard let list = evaluate(c.args[0], depth: depth + 1).arrayValue else { return .array([]) }
        let varName: String?
        switch c.args[1].kind {
        case .ref(let n): varName = n
        case .str(let s): varName = s.string
        case .value(let v): varName = v.stringValue?.string
        default: varName = nil
        }
        guard let name = varName, !name.isEmpty else { return .array([]) }
        let template = c.args[2]
        return .array(list.items.map { item in
            let substituted = substituteRef(template, name, item, depth: depth + 1)
            let result = evaluate(substituted, depth: depth + 1, schemaContext: schemaContext)
            if schemaContext, let el = elementOf(result) { return .element(evaluateElementInline(el, depth: depth + 1)) }
            return result
        })
    }

    /// lang-core evaluator.ts: substituteRef (loop-variable refs become the item).
    func substituteRef(_ node: ASTNode, _ name: String, _ value: PropValue, depth: Int) -> ASTNode {
        subst(node, Substitution(name: name, value: value), depth)
    }

    /// One substitution: the loop variable, its item, and the rewrites done so far by node identity.
    final class Substitution {
        let name: String
        let value: PropValue
        var memo: [ObjectIdentifier: (node: ASTNode, depth: Int)] = [:]
        init(name: String, value: PropValue) { self.name = name; self.value = value }
    }

    /// A shared subtree is rewritten once per depth it can be reused at (a result built deeper, with no
    /// cut, holds shallower). Each node kind is rewritten in its own small function (small frames).
    private func subst(_ node: ASTNode, _ ctx: Substitution, _ depth: Int) -> ASTNode {
        if let done = ctx.memo[ObjectIdentifier(node)], depth <= done.depth { return done.node }
        guard charge() else { return .null }
        if depth >= nestingLimit { _ = depthFailure(); return .null }
        let failures = depthFailures &+ budgetCuts
        let out: ASTNode
        switch node.tag {
        case .ref: out = rewriteRef(node, ctx, depth)
        case .ternary: out = rewriteTernary(node, ctx, depth + 1)
        case .binOp: out = rewriteBinary(node, ctx, depth + 1)
        case .member, .index, .unaryOp, .assign: out = rewriteUnary(node, ctx, depth + 1)
        case .arr, .obj, .comp: out = rewriteList(node, ctx, depth + 1)
        default: return node
        }
        if failures == depthFailures &+ budgetCuts { ctx.memo[ObjectIdentifier(node)] = (out, depth) }
        return out
    }

    private func rewriteRef(_ node: ASTNode, _ ctx: Substitution, _ depth: Int) -> ASTNode {
        guard case .ref(let n) = node.kind, n == ctx.name else { return node }
        // The item counts its own height where it lands, so the rewritten tree stays within the budget.
        if depth + ctx.value.height >= nestingLimit { _ = depthFailure(); return .null }
        return ASTNode(.value(ctx.value))
    }

    private func rewriteTernary(_ node: ASTNode, _ ctx: Substitution, _ d: Int) -> ASTNode {
        guard case .ternary(let c, let t, let e) = node.kind else { return node }
        let c2 = subst(c, ctx, d), t2 = subst(t, ctx, d), e2 = subst(e, ctx, d)
        return c2 === c && t2 === t && e2 === e ? node : ASTNode(.ternary(c2, t2, e2))
    }

    private func rewriteBinary(_ node: ASTNode, _ ctx: Substitution, _ d: Int) -> ASTNode {
        guard case .binOp(let op, let l, let r) = node.kind else { return node }
        let l2 = subst(l, ctx, d), r2 = subst(r, ctx, d)
        return l2 === l && r2 === r ? node : ASTNode(.binOp(op, l2, r2))
    }

    private func rewriteUnary(_ node: ASTNode, _ ctx: Substitution, _ d: Int) -> ASTNode {
        switch node.kind {
        case .member(let o, let f): let o2 = subst(o, ctx, d); return o2 === o ? node : ASTNode(.member(o2, f))
        case .index(let o, let i):
            let o2 = subst(o, ctx, d), i2 = subst(i, ctx, d)
            return o2 === o && i2 === i ? node : ASTNode(.index(o2, i2))
        case .unaryOp(let op, let o): let o2 = subst(o, ctx, d); return o2 === o ? node : ASTNode(.unaryOp(op, o2))
        case .assign(let t, let v): let v2 = subst(v, ctx, d); return v2 === v ? node : ASTNode(.assign(t, v2))
        default: return node
        }
    }

    private func rewriteList(_ node: ASTNode, _ ctx: Substitution, _ d: Int) -> ASTNode {
        var changed = false
        func sub(_ n: ASTNode) -> ASTNode { let x = subst(n, ctx, d); if x !== n { changed = true }; return x }
        let result: ASTNode
        switch node.kind {
        case .arr(let els): result = ASTNode(.arr(els.map(sub)))
        case .obj(let entries): result = ASTNode(.obj(entries.map { ($0.0, sub($0.1)) }))
        case .comp(let c): result = ASTNode(.comp(c.with(args: c.args.map(sub), mappedProps: c.mappedProps?.map { ($0.0, sub($0.1)) })))
        default: return node
        }
        return changed ? result : node
    }

    // MARK: actions

    /// lang-core evaluator.ts: evaluateActionCall (a step call is a one-step plan, an invalid step an
    /// empty plan; Action([...]) flattens).
    private func evaluateActionCall(_ c: CallNode, depth: Int) -> PropValue {
        if c.name == "Action" {
            let list = c.args.isEmpty ? PropValue.array([]) : evaluate(c.args[0], depth: depth + 1)
            return PropValue(storage: .plan(flattenPlans(list.arrayValue?.items ?? [], depth: depth)))
        }
        switch c.name {
        case "ToAssistant":
            let args = evaluateArgs(c, builtinCalls["ToAssistant"]!.params, depth: depth)
            let message = args["message"] ?? .undefined, context = args["context"] ?? .undefined
            let text = message.isNullish ? LangText.empty : message.jsString()
            guard budget.built(text.utf16.count) else { budgetSpent(); return .null }
            return .plan([.continueConversation(message: text, context: context.isNullish ? nil : context)])
        case "OpenUrl":
            let url = evaluateArgs(c, builtinCalls["OpenUrl"]!.params, depth: depth)["url"] ?? .undefined
            let text = url.isNullish ? LangText.empty : url.jsString()
            guard budget.built(text.utf16.count) else { budgetSpent(); return .null }
            return .plan([.openURL(text)])
        case "Run":
            if case .runtimeRef(let n, let t)? = c.args.first?.kind { return .plan([.run(statementId: n, refType: t)]) }
            return .plan([])
        case "Set":
            if c.args.count >= 2, case .stateRef(let n) = c.args[0].kind { return .plan([.set(target: n, valueAST: c.args[1])]) }
            return .plan([])
        case "Reset":
            let targets = c.args.compactMap { a -> String? in if case .stateRef(let n) = a.kind { return n }; return nil }
            return .plan(targets.isEmpty ? [] : [.reset(targets: targets)])
        default: return .plan([])
        }
    }

    /// lang-core evaluator.ts: flattenPlans + ownSteps (plans and stray step objects become one plan;
    /// a custom step read from data is dropped).
    private func flattenPlans(_ values: [PropValue], depth: Int) -> ActionPlan {
        var steps: [ActionStep] = []
        for v in values {
            switch v.storage {
            case .plan(let p): steps.append(contentsOf: p.steps)
            case .element: steps.append(.unknown(v))
            case .object(let o):
                if o.origin == .program, let list = o.get("steps")?.arrayValue {
                    steps.append(contentsOf: list.items.compactMap { stepFromData($0, depth: depth) })
                } else if o.has("type") {
                    if let s = stepFromData(v, depth: depth) { steps.append(s) }
                }
            default: break
            }
        }
        return ActionPlan(steps: steps)
    }
}

extension PropValue {
    static func plan(_ steps: [ActionStep]) -> PropValue { PropValue(storage: .plan(ActionPlan(steps: steps))) }
    static func element(_ e: ElementNode) -> PropValue { PropValue(storage: .element(e)) }
}

/// A step given as data (lang-core keeps any object with a `type`): the typed step when a program
/// built it with the expected fields, nil for a data `custom_action` (ownSteps), else `.unknown`.
func stepFromData(_ v: PropValue, depth: Int = 0) -> ActionStep? {
    guard let o = v.objectValue else { return v.isNullish ? nil : .unknown(v) }
    guard o.origin == .program else { return .unknown(v) }
    let type = o.get("type")?.stringValue?.string
    func text(_ k: String) -> LangText? { o.get(k)?.stringValue }
    switch type {
    case "custom_action": return nil
    case "run":
        if let id = text("statementId"), let t = text("refType").flatMap({ RefType(rawValue: $0.string) }) { return .run(statementId: id.string, refType: t) }
    case "continue_conversation":
        if let m = text("message") { let c = o.get("context"); return .continueConversation(message: m, context: c == nil || c!.isUndefined ? nil : c) }
    case "open_url": if let u = text("url") { return .openURL(u) }
    case "set": if let t = text("target"), let ast = o.get("valueAST") { return .set(target: t.string, valueAST: ASTNode.fromData(ast, depth: depth)) }
    case "reset":
        if let list = o.get("targets")?.arrayValue {
            let names = list.items.compactMap { $0.stringValue?.string }
            if names.count == list.items.count { return .reset(targets: names) }
        }
    default: break
    }
    return .unknown(v)
}

/// lang-core: `e instanceof Error ? e.message : String(e)` for a host function's error: a
/// LocalizedError's description, an NSError's `localizedDescription`, else the error's own text
/// (as a tool's error). A `DecodingError` gives its reason and the path, not its debug dump.
package func errorMessage(_ error: Error) -> String {
    if let e = error as? DecodingError { return decodingMessage(e) }
    if let e = error as? LocalizedError, let d = e.errorDescription { return d }
    // Only a real NSError: any Swift error bridges to one, with a generic "couldn't be completed" text.
    if type(of: error) is NSError.Type { return (error as NSError).localizedDescription }
    return String(describing: error)
}

/// "The given data was not valid JSON." / "No value for key \"id\" at items.0".
private func decodingMessage(_ error: DecodingError) -> String {
    let context: DecodingError.Context
    var reason: String?
    switch error {
    case .dataCorrupted(let c): context = c
    case .keyNotFound(let key, let c): context = c; reason = "No value for key \"\(key.stringValue)\""
    case .typeMismatch(_, let c), .valueNotFound(_, let c): context = c
    @unknown default: return error.localizedDescription
    }
    let path = context.codingPath.map { $0.intValue.map(String.init) ?? $0.stringValue }.joined(separator: ".")
    let text = reason ?? context.debugDescription
    return path.isEmpty ? text : "\(text) at \(path)"
}

/// The longest string `+` builds (UTF-16 units); a longer result fails the prop (size limit).
let maxStringUnits = 16_777_216

/// An array item by number (`a[1]`); anything else is undefined.
func arrayItem(_ a: PropArray, _ index: Double) -> PropValue {
    guard index.isFinite, index >= 0, index < Double(a.items.count), index.rounded(.towardZero) == index else { return .undefined }
    return a.items[Int(index)]
}

/// Own-property read (`obj[key]`), the one member rule (deviation 1): an array's items and `length`, a
/// string's code units and `length`, an element's lang-core fields, an object's own keys. Inherited
/// names (`constructor`, `toString`, `__proto__`, ...) are ordinary names and read as undefined.
func readProperty(_ v: PropValue, _ key: String) -> PropValue {
    switch v.storage {
    case .undefined, .null, .bool, .number: return .undefined
    case .array(let a):
        if key == "length" { return .number(Double(a.items.count)) }
        if isArrayIndexKey(key) { return arrayItem(a, Double(key)!) }
        return .undefined
    case .string(let s):
        if key == "length" { return .number(Double(s.utf16.count)) }
        if isArrayIndexKey(key), let n = Int(key), n < s.utf16.count { return .text(LangText(utf16: [s.utf16[n]])) }
        return .undefined
    case .element(let e):
        switch key {
        case "type": return .string("element")
        case "typeName": return .string(e.typeName)
        case "props": return .object(e.props)
        case "partial": return .bool(e.partial)
        case "hasDynamicProps": return .bool(e.hasDynamicProps)
        case "statementId": return e.statementId.map { .string($0) } ?? .undefined
        case "componentId": return e.componentId.map { .string($0) } ?? .undefined
        default: return .undefined
        }
    case .object(let o): return o.get(key) ?? .undefined
    case .plan, .binding, .expression: return v.asData().objectValue?.get(key) ?? .undefined
    }
}

/// lang-core queryManager.ts `MutationResult`: a mutation's state as `resolveRef` reads it.
public struct MutationResult: Sendable {
    @frozen public enum Status: String, Sendable { case idle, loading, success, error }
    public var status: Status
    public var data: PropValue
    public var error: PropValue
    public init(status: Status, data: PropValue = .null, error: PropValue = .null) { self.status = status; self.data = data; self.error = error }
    /// A mutation that has not run.
    public static let idle = MutationResult(status: .idle)
    /// `{status, data, error}`.
    public var value: PropValue {
        var b = ObjectBuilder()
        b.set("status", .string(status.rawValue)); b.set("data", data); b.set("error", error)
        return .object(b.build())
    }
}
