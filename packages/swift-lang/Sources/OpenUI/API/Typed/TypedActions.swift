// Typed actions and functions: the action prop type (`OpenUIActionPlan`), library actions
// (`@OpenUIAction struct`, lang-core `defineAction`) and library functions (`@OpenUIFunction struct`, lang-core `defineFunction`). Like the component
// macro, the two macros expand to the plain declarations below (`OpenUIActionDefinition`,
// `OpenUIFunctionDefinition`), which can be written by hand.
import Observation
import SwiftUI

// MARK: The action prop

/// An action prop (react-lang `action()`, `ActionExpression` in the prompt): the action the model
/// wrote, run as a press of your control. `var onBook: OpenUIActionPlan?` is nil when the model wrote
/// no action; call it (`onBook?()`) from a button.
public struct OpenUIActionPlan {
    /// The steps the model wrote.
    public let action: OpenUIActionPlanValue
    let run: @MainActor () -> Void

    /// A plan that runs `perform` (previews and tests; the renderer builds plans from the program).
    public init(_ action: OpenUIActionPlanValue? = nil, perform: @escaping @MainActor () -> Void) {
        self.action = action ?? .noSteps
        run = perform
    }

    init(action: OpenUIActionPlanValue, run: @escaping @MainActor () -> Void) {
        self.action = action; self.run = run
    }

    /// Runs the plan (on the main actor, as a SwiftUI action does), also while the message streams
    /// (react-lang `triggerAction`; controls are disabled meanwhile).
    @MainActor public func callAsFunction() { run() }
}

extension OpenUIActionPlan: OpenUIPropValue {
    public static var openUIPropType: OpenUIPropType { .action }
    /// A plan is an action the model wrote on this component, never a plain value.
    public init?(_openUIValue: OpenUIValue) { return nil }
    public var openUIValue: OpenUIValue { .null }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> OpenUIActionPlan? {
        guard case .action(let plan) = value.kind else { return nil }
        return scope.actionPlan(plan)
    }
}

extension OpenUIComponentContext {
    /// The plan in `prop` as an `OpenUIActionPlan` (nil when the model wrote no action).
    func actionPlan(_ prop: String) -> OpenUIActionPlan? {
        action(prop).flatMap { actionPlan($0, key: prop) }
    }

    /// `plan` run as a press of this component (`key`: the prop path).
    func actionPlan(_ plan: OpenUIActionPlanValue, key: String) -> OpenUIActionPlan {
        let node = self.node, session = self.session
        let label = pressLabel(plan)
        let press = OpenUIPress(label: label) {
            session.press(node, label: label, action: plan, validatesForm: false, form: node.drawnFormScope)
        }
        collector?.presses.append(press)
        return OpenUIActionPlan(action: plan, run: { press() })
    }

    /// The context of the child component made from `element` (a component the prop `prop` holds;
    /// its `occurrence`-th one when the element is listed more than once).
    func childContext(of element: OpenUIElement, prop: String? = nil, occurrence: Int = 0) -> OpenUIComponentContext? {
        _ = node.content
        guard let child = node.child(of: element, prop: prop, occurrence: occurrence) else { return nil }
        // A component draws through its own node, which records its presses; a part's are this one's.
        return OpenUIComponentContext(node: child, session: session, collector: child.kind == .part ? collector : nil,
                                      reports: reports)
    }
}

// MARK: Library actions

/// A library action (react-lang `defineAction`): `@OpenUIAction struct CopyToClipboard { var text: String }`.
/// The model writes `@CopyToClipboard("hi")` in an action; a press delivers it to
/// `.onOpenUIAction(CopyToClipboard.self) { action in ... }`, or, with no typed handler, to
/// `.onOpenUIAction` as `.custom(name:params:_)`.
public protocol OpenUIActionType {
    static var openUIAction: OpenUIActionDefinition { get }
    /// The action from the params of a press (nil when they do not fit).
    init?(openUIParams params: OpenUIValue)
}

/// A library action's declaration: its name (`@Name(...)`), description and params in positional order.
public struct OpenUIActionDefinition: Sendable {
    public let name: String
    public let description: String
    public let params: [OpenUIProp]

    public init(name: String, description: String = "", params: [OpenUIProp]) {
        self.name = name; self.description = description; self.params = params
    }
}

/// A library action (react-lang `defineAction`): the stored properties are the params, the `///`
/// comment the description.
@attached(member, names: named(openUIAction), named(openUIMake))
@attached(extension, conformances: OpenUIActionType, names: named(init(openUIParams:)))
public macro OpenUIAction() = #externalMacro(module: "OpenUIMacros", type: "OpenUIActionMacro")

// MARK: Functions

/// A library function (react-lang `defineFunction`): `@OpenUIFunction struct Percent { var part:
/// Double; var total: Double; func callAsFunction() -> Double }`. The model calls it as
/// `@Percent(3, 4)`; bad arguments or a result of another type give null; a throw gives null and is
/// reported as lang-core reports it (`runtime-error`, `@Percent threw: <message>`).
public protocol OpenUIFunctionType {
    static var openUIFunction: OpenUIFunctionDefinition { get }
}

/// A library function's declaration: name, description, params in positional order, the result
/// type and the implementation (called with the arguments by param name).
public struct OpenUIFunctionDefinition: Sendable {
    public let name: String
    public let description: String
    public let params: [OpenUIProp]
    public let returns: OpenUIPropType?
    /// The result is optional (`Double?`): zod's `.nullable()`, a null result is valid.
    let returnsNullable: Bool
    let call: @Sendable (OpenUIValue) throws -> OpenUIValue

    /// - `call`: builds the result from the arguments object; nil gives null, a throw is reported.
    public init<R: OpenUIPropValue>(name: String, description: String = "", params: [OpenUIProp], returns: R.Type,
                                    call: @escaping @Sendable (OpenUIObjectValues) throws -> R?) {
        self.name = name; self.description = description; self.params = params; self.returns = R.openUIPropType
        returnsNullable = R.self is any OpenUIOptionalType.Type
        // The result as an existential, so the stored closure does not capture `R`.
        let erased: @Sendable (OpenUIObjectValues) throws -> (any OpenUIPropValue)? = call
        self.call = { args in try erased(OpenUIObjectValues(value: args))?.openUIValue ?? .null }
    }

    /// The parser's implementation.
    var implementation: OpenUIFunctionImplementation { OpenUIFunctionImplementation { args in try self.call(OpenUIValue(.object(args))) } }
}

/// `Optional`, to tell an optional result type.
protocol OpenUIOptionalType {}
extension Optional: OpenUIOptionalType {}

/// Makes a struct a library function (react-lang `defineFunction`): its stored properties are the
/// params, in order; `callAsFunction()` computes the result; the type's name is the name the model
/// calls (`@Percent(...)`). Register it with `OpenUILibrary(root:components:functions:)` or
/// `.extend(functions:)`.
@attached(member, names: named(openUIFunction))
@attached(extension, conformances: OpenUIFunctionType)
public macro OpenUIFunction() = #externalMacro(module: "OpenUIMacros", type: "OpenUIFunctionMacro")

// MARK: Typed handlers

extension View {
    /// Handles one library action: a press of `@CopyToClipboard(...)` calls `handler` with the
    /// action's params and does not reach `onOpenUIAction(_:)`. Params that do not fit the type
    /// leave the event to the general handler.
    public func onOpenUIAction<A: OpenUIActionType>(_ type: A.Type, _ handler: @escaping @MainActor (A) -> Void) -> some View {
        transformEnvironment(\.openUISetupTypedActions) { handlers in
            handlers.named[A.openUIAction.name] = { params in
                guard let action = A(openUIParams: params) else { return false }
                handler(action)
                return true
            }
        }
    }
}

/// The typed action handlers set with `onOpenUIAction(_:_:)`, by action name.
struct OpenUISetupTypedActions: @unchecked Sendable {
    var named: [String: @MainActor (OpenUIValue) -> Bool] = [:]
}

extension EnvironmentValues {
    @Entry var openUISetupTypedActions = OpenUISetupTypedActions()
}

// MARK: Names

/// lang-core's built-in calls and reserved names: a library function or action may not use them.
let openUIReservedCallNames: Set<String> = [
    "Count", "First", "Last", "Sum", "Avg", "Min", "Max", "Sort", "Filter", "Round", "Abs", "Floor", "Ceil", "Each",
    "Run", "ToAssistant", "OpenUrl", "Set", "Reset", "Action", "Query", "Mutation",
]
