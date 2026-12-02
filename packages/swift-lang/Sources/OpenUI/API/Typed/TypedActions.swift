// Typed actions and functions: the action prop type (`OpenUIActionPlan`), library actions
// (`@OpenUIAction struct`, lang-core `defineAction`) and library functions (`@OpenUIFunction struct`, lang-core `defineFunction`). Like the component
// macro, the two macros expand to the plain declarations below (`OpenUIActionDefinition`,
// `OpenUIFunctionDefinition`), which can be written by hand.
import Observation
import SwiftUI

// MARK: The action prop

/// An action prop (react-lang `action()`, `ActionExpression` in the prompt): the action the model
/// wrote, run as a press of your control. `var onBook: OpenUIActionPlan?` is nil when the model wrote
/// no action; call it (`onBook?()`) from a button. `isRunning` is true while the plan waits on a
/// mutation (disable the control, show progress).
public struct OpenUIActionPlan {
    /// The steps the model wrote.
    public let action: OpenUIActionPlanValue
    let run: @MainActor () -> Void
    let running: @MainActor () -> Bool
    /// The key the plan counts as running under (nil for a plan made with `init(_:perform:)`).
    let runKey: String?

    /// A plan that runs `perform` (previews and tests; the renderer builds plans from the program).
    public init(_ action: OpenUIActionPlanValue? = nil, perform: @escaping @MainActor () -> Void) {
        self.action = action ?? .noSteps
        run = perform
        running = { false }
        runKey = nil
    }

    init(action: OpenUIActionPlanValue, runKey: String, run: @escaping @MainActor () -> Void,
         running: @escaping @MainActor () -> Bool) {
        self.action = action; self.runKey = runKey; self.run = run; self.running = running
    }

    /// Runs the plan (on the main actor, as a SwiftUI action does). Ignored while the message streams.
    @MainActor public func callAsFunction() { run() }

    /// The plan waits on a mutation (`@Run(mutation)`) before its remaining steps.
    @MainActor public var isRunning: Bool { running() }
}

extension OpenUIActionPlan: OpenUIPropValue {
    public static var openUIPropType: OpenUIPropType { .action }
    /// A plan is an action the model wrote on this component, never a plain value.
    public init?(openUIValue: OpenUIValue) { return nil }
    public var openUIValue: OpenUIValue { .null }
    @MainActor public static func openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> OpenUIActionPlan? {
        guard case .action(let plan) = value.kind else { return nil }
        return scope.actionPlan(plan)
    }
}

extension OpenUIComponentContext {
    /// The plan in `prop` as an `OpenUIActionPlan` (nil when the model wrote no action).
    public func actionPlan(_ prop: String) -> OpenUIActionPlan? {
        action(prop).flatMap { actionPlan($0, key: prop) }
    }

    /// `plan` run as a press of this component, counted as running under `key` (the prop path).
    func actionPlan(_ plan: OpenUIActionPlanValue, key: String) -> OpenUIActionPlan {
        let node = self.node, session = self.session
        let label = pressLabel(plan)
        let runKey = "\(node.id)/\(key)"
        let press = OpenUIPress(label: label) {
            session.press(node, label: label, action: plan, validatesForm: false, includesForm: true, form: node.drawnFormScope,
                          runKey: runKey)
        }
        collector?.presses.append(press)
        return OpenUIActionPlan(action: plan, runKey: runKey, run: { press() }, running: { session.runningPlans[runKey] != nil })
    }

    /// The context of the child component made from `element` (a component this prop holds).
    func childContext(of element: OpenUIElement) -> OpenUIComponentContext? {
        _ = node.content
        guard let child = node.children.values.first(where: { $0.element === element }) else { return nil }
        return OpenUIComponentContext(node: child, session: session, collector: collector, theme: theme, colors: colors,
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

/// Makes a struct a library action (react-lang `defineAction`): its stored properties are the
/// params, in order; the `///` comment is the description. Register it with
/// `OpenUILibrary(components:actions:)` or `.extend(actions:)`.
///
/// ```swift
/// /// Copy text to the clipboard.
/// @OpenUIAction struct CopyToClipboard { var text: String }
/// ```
@attached(member, names: named(openUIAction), named(openUIMake))
@attached(extension, conformances: OpenUIActionType, names: named(init(openUIParams:)))
public macro OpenUIAction() = #externalMacro(module: "OpenUIMacros", type: "OpenUIActionMacro")

// MARK: Functions

/// A library function (react-lang `defineFunction`): `@OpenUIFunction struct Percent { var part:
/// Double; var total: Double; func callAsFunction() -> Double }`. The model calls it as
/// `@Percent(3, 4)`; bad arguments, a throw or a result of another type give null.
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
    let call: @Sendable (OpenUIValue) -> OpenUIValue

    /// - `call`: builds the result from the arguments object; nil (or a throw) gives null.
    public init<R: OpenUIPropValue>(name: String, description: String = "", params: [OpenUIProp], returns: R.Type,
                                    call: @escaping @Sendable (OpenUIObjectValues) throws -> R?) {
        self.name = name; self.description = description; self.params = params; self.returns = R.openUIPropType
        // The result as an existential, so the stored closure does not capture `R`.
        let erased: @Sendable (OpenUIObjectValues) throws -> (any OpenUIPropValue)? = call
        self.call = { args in ((try? erased(OpenUIObjectValues(value: args))) ?? nil)?.openUIValue ?? .null }
    }

    /// The parser's implementation.
    var implementation: OpenUIFunctionImplementation { OpenUIFunctionImplementation { args in self.call(OpenUIValue(.object(args))) } }
}

/// Makes a struct a library function (react-lang `defineFunction`): its stored properties are the
/// params, in order; `callAsFunction()` computes the result; the type's name is the name the model
/// calls (`@Percent(...)`). Register it with `OpenUILibrary(components:functions:)` or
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
