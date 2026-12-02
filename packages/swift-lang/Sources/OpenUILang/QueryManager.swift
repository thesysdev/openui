// lang-core runtime/queryManager.ts (declaration parts): toQueryNode, the mutation counterpart,
// stableStringify, buildCacheKey, QueryNode, MutationNode (MutationResult is in Evaluator.swift).
// Scheduling, fetching and caching stay in the renderer.

/// lang-core `QueryNode`: a query declaration evaluated against the current state and results.
public struct QueryNode: Sendable {
    public var statementId: String
    public var toolName: String
    public var args: PropValue
    public var defaults: PropValue
    /// Seconds between refetches, when declared.
    public var refreshInterval: Double?
    /// The `$state` values the args read.
    public var deps: PropObject?
    public var complete: Bool
    public var waitFor: [String]?
    init(statementId: String, toolName: String, args: PropValue, defaults: PropValue, refreshInterval: Double?,
                deps: PropObject?, complete: Bool, waitFor: [String]?) {
        self.statementId = statementId; self.toolName = toolName; self.args = args; self.defaults = defaults
        self.refreshInterval = refreshInterval; self.deps = deps; self.complete = complete; self.waitFor = waitFor
    }
    /// lang-core queryManager.ts `buildCacheKey(toolName, args, deps)`.
    public var cacheKey: String {
        toolName + "::" + stableStringify(args) + (deps.map { "::" + stableStringify(.object($0)) } ?? "")
    }
}

/// The mutation counterpart of `QueryNode`: the tool name and the args to call it with.
public struct MutationNode: Sendable {
    public var statementId: String
    public var toolName: String
    public var args: PropValue
    init(statementId: String, toolName: String, args: PropValue) { self.statementId = statementId; self.toolName = toolName; self.args = args }
}

extension ParseResult {
    /// lang-core queryManager.ts `toQueryNode`: evaluates the tool name, args, defaults and refresh
    /// interval (errors go to `ctx.reportError`).
    public func toQueryNode(_ q: QueryStatementInfo, _ ctx: EvaluationContext) -> QueryNode {
        let ev = Evaluator(self, ctx)
        ev.report = { message in ctx.reportError(OpenUIError(source: .runtime, code: .runtimeError, message: message, statementId: q.statementId)) }
        func eval(_ n: ASTNode?) -> PropValue { n.map { ev.evaluate($0, depth: 0) } ?? .null }
        var deps = ObjectBuilder()
        for ref in q.deps ?? [] { deps.set(ref, ev.getState(ref)) }
        let tool = eval(q.toolAST)
        let refresh = q.refreshAST.map { toNumber(ev.evaluate($0, depth: 0)) }
        if let message = ev.aborted { ev.report?(message) }
        return QueryNode(statementId: q.statementId, toolName: tool.isNullish ? "" : tool.jsString().string,
                         args: eval(q.argsAST), defaults: eval(q.defaultsAST), refreshInterval: refresh,
                         deps: deps.count > 0 ? deps.build() : nil, complete: q.complete, waitFor: q.waitFor)
    }

    /// The mutation counterpart of `toQueryNode`: the tool name and evaluated args.
    public func toMutationNode(_ m: MutationStatementInfo, _ ctx: EvaluationContext) -> MutationNode {
        let ev = Evaluator(self, ctx)
        ev.report = { message in ctx.reportError(OpenUIError(source: .runtime, code: .runtimeError, message: message, statementId: m.statementId)) }
        let tool = m.toolAST.map { ev.evaluate($0, depth: 0) } ?? .null
        let args = m.argsAST.map { ev.evaluate($0, depth: 0) } ?? .null
        if let message = ev.aborted { ev.report?(message) }
        return MutationNode(statementId: m.statementId, toolName: tool.isNullish ? "" : tool.jsString().string, args: args)
    }
}

/// lang-core queryManager.ts: stableStringify (keys sorted by UTF-16 code units, as JavaScript sorts, at every level; undefined, NaN and
/// infinities spelled out so they do not collide). Cut as `json()` is: past `maxJSONUnits` UTF-16
/// units every value not yet written is `null`, so a shared value's exponential size stays bounded.
func stableStringify(_ value: PropValue) -> String {
    enum Piece { case value(PropValue), text(String) }
    var out = ""
    var units = 0
    var work: [Piece] = [.value(value)]
    func write(_ t: String) { out += t; units += t.utf16.count }
    while let piece = work.popLast() {
        guard case .value(let v) = piece else { if case .text(let t) = piece { write(t) }; continue }
        if units >= maxJSONUnits { write("null"); continue }
        switch v.storage {
        case .undefined: write("\"__undefined__\"")
        case .number(let n) where n.isNaN: write("\"__NaN__\"")
        case .number(let n) where n == .infinity: write("\"__Inf__\"")
        case .number(let n) where n == -.infinity: write("\"__-Inf__\"")
        case .array(let a):
            write("[")
            work.append(.text("]"))
            for (i, item) in a.items.enumerated().reversed() { work.append(.value(item)); if i > 0 { work.append(.text(",")) } }
        case .object(let o):
            write("{")
            work.append(.text("}"))
            for (i, key) in o.keys.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }).enumerated().reversed() {
                work.append(.value(o.get(key)!))
                work.append(.text((i > 0 ? "," : "") + jsonQuoted(key) + ":"))
            }
        case .element, .plan, .binding, .expression: work.append(.value(v.asData()))
        default: write(v.json().string)
        }
    }
    return out
}
