import Foundation

// lang-core parser/types.ts: ParamDef, ElementNode, OpenUIError, ActionStep, ActionPlan,
// QueryStatementInfo, MutationStatementInfo, ParseResult.

/// lang-core `ParamDef`: one parameter of a component, function or action, in positional order.
public struct ParamDef: Sendable {
    public let name: String
    public let required: Bool
    /// The JSON Schema `default`, used when a required value is missing or null.
    public let defaultValue: PropValue?
    /// The JSON Schema fragment (with data `$ref`s inlined).
    public let schema: PropValue?
    public init(name: String, required: Bool, defaultValue: PropValue? = nil, schema: PropValue? = nil) {
        self.name = name; self.required = required; self.defaultValue = defaultValue; self.schema = schema
    }
}

/// lang-core `ElementNode`: one component call with its positional arguments mapped to named props.
/// Immutable; a static element (`hasDynamicProps == false`) is returned as the same instance by
/// every evaluation.
public final class ElementNode: Sendable, Hashable {
    /// Component name as defined in the library.
    public let typeName: String
    public let props: PropObject
    /// The statement the element came from (nil for an inline call).
    public let statementId: String?
    /// The call's id: its statement's name, or `name.n` for the nth call inside statement `name`.
    public let componentId: String?
    /// True while the parser has not received all tokens for this node.
    public let partial: Bool
    /// False when every prop is static and evaluation can return the element as is.
    public let hasDynamicProps: Bool
    let height: Int

    init(typeName: String, props: PropObject, statementId: String?, componentId: String?, partial: Bool, hasDynamicProps: Bool) {
        self.typeName = typeName; self.props = props; self.statementId = statementId
        self.componentId = componentId; self.partial = partial; self.hasDynamicProps = hasDynamicProps
        height = props.height + 1
    }
    /// lang-core parser/materialize.ts: withStatementId (a copy when tagged with another statement).
    func with(statementId id: String) -> ElementNode {
        if statementId == id { return self }
        return ElementNode(typeName: typeName, props: props, statementId: id, componentId: componentId, partial: partial, hasDynamicProps: hasDynamicProps)
    }
    func with(props: PropObject, hasDynamicProps: Bool) -> ElementNode {
        ElementNode(typeName: typeName, props: props, statementId: statementId, componentId: componentId, partial: partial, hasDynamicProps: hasDynamicProps)
    }
    public static func == (a: ElementNode, b: ElementNode) -> Bool { PropValue(storage: .element(a)) == PropValue(storage: .element(b)) }
    public func hash(into hasher: inout Hasher) { hasher.combine(typeName); hasher.combine(componentId) }
}

/// lang-core `OpenUIError`: a structured, LLM-friendly diagnostic with a humanized message.
public struct OpenUIError: Error, Sendable, Hashable, LocalizedError, CustomStringConvertible {
    /// lang-core `OpenUIErrorSource`.
    @frozen public enum Source: String, Sendable { case parser, runtime, query, mutation }
    /// lang-core `OpenUIErrorCode`, plus the native `depth-limit` and `unknown-action-step`.
    public enum Code: String, Sendable {
        case missingRequired = "missing-required", nullRequired = "null-required"
        case unknownComponent = "unknown-component", inlineReserved = "inline-reserved"
        case excessArgs = "excess-args", typeMismatch = "type-mismatch", unknownFunction = "unknown-function"
        case queryCycle = "query-cycle", noRoot = "no-root"
        case runtimeError = "runtime-error", renderError = "render-error"
        case parseException = "parse-exception", parseFailed = "parse-failed"
        case toolNotFound = "tool-not-found", toolError = "tool-error", mcpError = "mcp-error"
        case depthLimit = "depth-limit", unknownActionStep = "unknown-action-step"
        /// Native, for renderers: an input too large to render.
        case sizeLimit = "size-limit"
    }
    public enum Severity: String, Sendable { case warning }

    public let source: Source
    public let code: Code
    public let message: String
    public let statementId: String?
    public let component: String?
    public let path: String?
    public let toolName: String?
    public let hint: String?
    public let severity: Severity?

    public init(source: Source, code: Code, message: String, statementId: String? = nil, component: String? = nil,
                path: String? = nil, toolName: String? = nil, hint: String? = nil, severity: Severity? = nil) {
        self.source = source; self.code = code; self.message = message; self.statementId = statementId
        self.component = component; self.path = path; self.toolName = toolName; self.hint = hint; self.severity = severity
    }
    public static func == (a: OpenUIError, b: OpenUIError) -> Bool {
        a.source == b.source && a.code == b.code && a.message == b.message && a.statementId == b.statementId
            && a.component == b.component && a.path == b.path && a.toolName == b.toolName && a.hint == b.hint && a.severity == b.severity
    }
    public func hash(into hasher: inout Hasher) { hasher.combine(code); hasher.combine(message); hasher.combine(statementId) }

    /// `LocalizedError`: the humanized message (so `localizedDescription` reads it).
    public var errorDescription: String? { message }
    public var description: String { "\(code.rawValue): \(message)" }

    /// A step a host cannot run (`ActionStep.unknown`), e.g. a component listed in `Action([...])`.
    public static func unknownActionStep(_ step: PropValue, statementId: String?) -> OpenUIError {
        OpenUIError(source: .runtime, code: .unknownActionStep,
                    message: "Action step \(step.json().string) is not a known step; it is skipped",
                    statementId: statementId, hint: "Use @Run, @ToAssistant, @OpenUrl, @Set, @Reset or a library action")
    }

    /// The same diagnostic with a hint.
    func with(hint: String?) -> OpenUIError {
        OpenUIError(source: source, code: code, message: message, statementId: statementId, component: component,
                    path: path, toolName: toolName, hint: hint, severity: severity)
    }
}

/// lang-core: the `refType` of a `RuntimeRef`.
@frozen public enum RefType: String, Sendable { case query, mutation }

/// lang-core `ReactiveAssign`: a `$binding` prop. A user edit evaluates `expr` with `$value` and
/// writes the result to `target` (`ParseResult.setValue`).
public struct ReactiveAssign: Sendable, Hashable {
    public let target: String
    public let expr: ASTNode
    /// JavaScript object identity: `==` in the language compares bindings by reference, as lang-core does.
    let identity = ValueIdentity()
    public init(target: String, expr: ASTNode) { self.target = target; self.expr = expr }
    public static func == (a: ReactiveAssign, b: ReactiveAssign) -> Bool { a.target == b.target && a.expr === b.expr }
    public func hash(into hasher: inout Hasher) { hasher.combine(target) }
}

/// A reference identity for value types that model JavaScript objects (plans, bindings).
final class ValueIdentity: Sendable {}

/// lang-core `ActionStep`, closed.
@frozen public enum ActionStep: Sendable, Hashable {
    /// `@Run(ref)`: execute a mutation or refetch a query.
    case run(statementId: String, refType: RefType)
    /// `@ToAssistant(message, context?)`.
    case continueConversation(message: LangText, context: PropValue?)
    /// `@OpenUrl(url)`.
    case openURL(LangText)
    /// `@Set($v, value)`: evaluate `valueAST` with `ParseResult.evaluate` when the step runs.
    case set(target: String, valueAST: ASTNode)
    /// `@Reset($a, $b)`: restore each declared default.
    case reset(targets: [String])
    /// A library action (`defineAction`); only the evaluator builds it, from a real call.
    case custom(name: String, params: PropObject)
    /// A value lang-core keeps as a step but no host can run (for example a component listed in
    /// `Action([...])`). Running it reports `OpenUIError.unknownActionStep`.
    case unknown(PropValue)

    /// For the iterative equality walk: the value pairs still to compare, or nil when unequal here.
    static func fieldsEqual(_ a: ActionStep, _ b: ActionStep) -> [(PropValue, PropValue)]? {
        switch (a, b) {
        case let (.run(x, p), .run(y, q)): return x == y && p == q ? [] : nil
        case let (.continueConversation(m, c), .continueConversation(n, d)):
            guard m == n, (c == nil) == (d == nil) else { return nil }
            return c.map { [($0, d!)] } ?? []
        case let (.openURL(x), .openURL(y)): return x == y ? [] : nil
        case let (.set(t, v), .set(u, w)): return t == u && v === w ? [] : nil
        case let (.reset(x), .reset(y)): return x == y ? [] : nil
        case let (.custom(n, p), .custom(m, q)): return n == m ? [(PropValue(storage: .object(p)), PropValue(storage: .object(q)))] : nil
        case let (.unknown(x), .unknown(y)): return [(x, y)]
        default: return nil
        }
    }
    public static func == (a: ActionStep, b: ActionStep) -> Bool {
        PropValue(storage: .plan(ActionPlan(steps: [a]))) == PropValue(storage: .plan(ActionPlan(steps: [b])))
    }
    public func hash(into hasher: inout Hasher) {
        switch self {
        case .run(let id, _): hasher.combine(0); hasher.combine(id)
        case .continueConversation(let m, _): hasher.combine(1); hasher.combine(m)
        case .openURL(let u): hasher.combine(2); hasher.combine(u)
        case .set(let t, _): hasher.combine(3); hasher.combine(t)
        case .reset(let t): hasher.combine(4); hasher.combine(t)
        case .custom(let n, _): hasher.combine(5); hasher.combine(n)
        case .unknown: hasher.combine(6)
        }
    }

    var height: Int {
        switch self {
        case .continueConversation(_, let c): return c?.height ?? 0
        case .set(_, let v): return v.height
        case .custom(_, let p): return p.height
        case .unknown(let v): return v.height
        default: return 0
        }
    }
}

/// lang-core `ActionPlan`: the ordered steps run when a button is pressed.
public struct ActionPlan: Sendable, Hashable {
    public let steps: [ActionStep]
    let height: Int
    /// JavaScript object identity (`$a == $a` holds for one plan, not for two equal ones).
    let identity = ValueIdentity()
    public init(steps: [ActionStep]) {
        self.steps = steps
        var h = 0
        for s in steps { let x = s.height; if x > h { h = x } }
        height = h + 3
    }
    public static func == (a: ActionPlan, b: ActionPlan) -> Bool { PropValue(storage: .plan(a)) == PropValue(storage: .plan(b)) }
    public func hash(into hasher: inout Hasher) { hasher.combine(steps.count) }
}

/// lang-core `QueryStatementInfo`: a `Query(tool, args, defaults, refresh)` declaration.
public struct QueryStatementInfo: Sendable {
    public let statementId: String
    public let toolAST: ASTNode?
    public let argsAST: ASTNode?
    public let defaultsAST: ASTNode?
    public let refreshAST: ASTNode?
    /// The `$state` names the args read.
    public let deps: [String]?
    /// The queries whose results the tool name or args read; it runs once each has a result.
    public let waitFor: [String]?
    public let complete: Bool
    public init(statementId: String, toolAST: ASTNode?, argsAST: ASTNode?, defaultsAST: ASTNode?, refreshAST: ASTNode?,
                deps: [String]?, waitFor: [String]?, complete: Bool) {
        self.statementId = statementId; self.toolAST = toolAST; self.argsAST = argsAST; self.defaultsAST = defaultsAST
        self.refreshAST = refreshAST; self.deps = deps; self.waitFor = waitFor; self.complete = complete
    }
}

/// lang-core `MutationStatementInfo`: a `Mutation(tool, args)` declaration.
public struct MutationStatementInfo: Sendable {
    public let statementId: String
    public let toolAST: ASTNode?
    public let argsAST: ASTNode?
    public init(statementId: String, toolAST: ASTNode?, argsAST: ASTNode?) {
        self.statementId = statementId; self.toolAST = toolAST; self.argsAST = argsAST
    }
}

/// lang-core `ParseResult`: the output of one parse (batch or streamed). Immutable and shareable;
/// the runtime entry points (Evaluator.swift, EvaluateTree.swift, StateField.swift,
/// QueryManager.swift, Serialize.swift) are methods on it.
public struct ParseResult: Sendable {
    public struct Meta: Sendable {
        /// True when the input was truncated (strings or brackets were closed automatically).
        public let incomplete: Bool
        /// References used but not defined (dropped as null).
        public let unresolved: [String]
        /// Value statements not reachable from the root.
        public let orphaned: [String]
        public let statementCount: Int
        /// Parser diagnostics, with lang-core's messages and hints.
        public let errors: [OpenUIError]
        public init(incomplete: Bool, unresolved: [String], orphaned: [String], statementCount: Int, errors: [OpenUIError]) {
            self.incomplete = incomplete; self.unresolved = unresolved; self.orphaned = orphaned
            self.statementCount = statementCount; self.errors = errors
        }
    }
    /// The root element, or nil.
    public let root: ElementNode?
    /// Set when the entry picks a component at runtime (`root = $t ? A : B`); see `evaluateRoot`.
    public let rootExpression: ASTNode?
    public let meta: Meta
    /// `$name` declarations with their default values, in declaration order.
    public let stateDeclarations: PropObject
    public let queryStatements: [QueryStatementInfo]
    public let mutationStatements: [MutationStatementInfo]
    let library: Library
    /// The statements as parsed, for `serialize()`.
    let program: [Statement]
    /// Values the program uses in several places (evaluation evaluates each once).
    let shared: Set<ObjectIdentifier>
    /// The statement names, in definition order (a redefinition keeps the first one's place).
    public var statementIds: [String] { program.map { $0.id } }
}

extension PropValue {
    /// lang-core's object form of an element, plan, binding or expression (what `JSON.stringify` and
    /// lang-core's data-reading code see).
    func asData() -> PropValue {
        switch storage {
        case .element(let e):
            var b = ObjectBuilder()
            b.set("type", .string("element")); b.set("typeName", .string(e.typeName))
            b.set("props", .object(e.props)); b.set("partial", .bool(e.partial))
            b.set("hasDynamicProps", .bool(e.hasDynamicProps))
            if let c = e.componentId { b.set("componentId", .string(c)) }
            if let s = e.statementId { b.set("statementId", .string(s)) }
            return .object(b.build())
        case .plan(let p):
            var b = ObjectBuilder()
            b.set("steps", .array(p.steps.map { $0.asData() }))
            return .object(b.build())
        case .binding(let r):
            var b = ObjectBuilder()
            b.set("__reactive", .string("assign")); b.set("target", .string(r.target)); b.set("expr", .object(r.expr.astData()))
            return .object(b.build())
        case .expression(let n): return .object(n.astData())
        default: return self
        }
    }
}

extension ActionStep {
    /// lang-core's object form of the step.
    func asData() -> PropValue {
        var b = ObjectBuilder()
        switch self {
        case .run(let id, let ref):
            b.set("type", .string("run")); b.set("statementId", .string(id)); b.set("refType", .string(ref.rawValue))
        case .continueConversation(let m, let c):
            b.set("type", .string("continue_conversation")); b.set("message", .text(m))
            if let c { b.set("context", c) }
        case .openURL(let u): b.set("type", .string("open_url")); b.set("url", .text(u))
        case .set(let t, let v): b.set("type", .string("set")); b.set("target", .string(t)); b.set("valueAST", .object(v.astData()))
        case .reset(let t): b.set("type", .string("reset")); b.set("targets", .array(t.map { .string($0) }))
        case .custom(let n, let p): b.set("type", .string("custom_action")); b.set("name", .string(n)); b.set("params", .object(p))
        case .unknown(let v): return v
        }
        return .object(b.build())
    }
}
