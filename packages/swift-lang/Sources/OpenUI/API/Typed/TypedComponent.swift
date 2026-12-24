// Typed components (react-lang `defineComponent`): `@OpenUIComponent` and `@OpenUIModel` read a
// struct's stored properties and expand to `_typedComponent` / `_typedModel` and typed reads.
import SwiftUI

/// Makes a SwiftUI `View` struct a component (react-lang `defineComponent`): its stored
/// properties are the props in order, its `///` comments the descriptions the model reads.
@attached(member, names: named(openUIComponent), named(openUIComponentName), named(openUIMake), named(_openUIOwner))
@attached(memberAttribute)
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue)
public macro OpenUIComponent() =
    #externalMacro(module: "OpenUIMacros", type: "OpenUIComponentMacro")

/// Expansion only: `@OpenUIComponent` puts it on the view's `body`, which then draws as the element
/// the struct was made from (`_OpenUIComponentBody`).
@_documentation(visibility: internal)
@attached(body)
public macro _OpenUIBody() = #externalMacro(module: "OpenUIMacros", type: "OpenUIBodyMacro")

/// A type the model writes as data: on a struct a named model (listed like a component, read by
/// its parent), with `(.inline)` an inline object (`z.object`), on an enum a union (`z.union`).
@attached(member, names: named(openUIComponent), named(openUIComponentName), named(openUIMake), named(openUIPropType),
          named(_openUIDecode), named(_openUIMake), named(openUIValue), named(openUITypeName))
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue, OpenUIBindable, names: named(openUIValue),
          named(openUIEmpty))
public macro OpenUIModel() = #externalMacro(module: "OpenUIMacros", type: "OpenUIModelMacro")

/// `@OpenUIModel(.inline)`: an object type written inline (see `OpenUIModel()`).
@attached(member, names: named(openUIComponent), named(openUIComponentName), named(openUIMake), named(openUIPropType),
          named(_openUIDecode), named(_openUIMake), named(openUIValue), named(openUITypeName))
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue, OpenUIBindable, names: named(openUIValue),
          named(openUIEmpty))
public macro OpenUIModel(_ kind: OpenUIModelKind) = #externalMacro(module: "OpenUIMacros", type: "OpenUIModelMacro")

/// The argument of `@OpenUIModel(.inline)`.
public enum OpenUIModelKind: Sendable {
    /// An object type the model writes inline (`{src: "...", alt: "..."}`), not a named model.
    case inline
}

/// The name the model sees (lang-core `tagSchemaId` on a type): on a component, model, action,
/// function, tool, prop or param, or an inline object, union or choice enum (printed by name).
@attached(peer)
public macro OpenUIName(_ name: String) = #externalMacro(module: "OpenUIMacros", type: "OpenUINameMacro")

/// A type `@OpenUIComponent` or `@OpenUIModel` made into a component.
public protocol OpenUIComponentType {
    /// The definition: register the type with `OpenUILibrary(root:components:)` or `extend(components:)`.
    static var openUIComponent: OpenUIComponentDefinition { get }
    /// The component's name (the macros write it as a literal): read where a definition refers
    /// to a component by name (a prop of the type, a group), so a component that holds itself
    /// (`var replies: [Comment]`) never reads its own definition while that is being built.
    static var openUIComponentName: String { get }
    /// The value for one element: nil when a required prop is missing or mistyped (the renderer
    /// then draws nothing for it). The macros write it with the memberwise initializer, called
    /// once per element with the values read from it.
    @MainActor static func openUIMake(_ context: OpenUIComponentContext) -> Self?
}

/// A component type is a prop type: `var flights: [FlightCard]` takes FlightCard children only,
/// each built from its element's props (draw them in order, `ForEach`).
extension OpenUIComponentType {
    public static var openUIComponentName: String { openUIComponent.name }
}

extension OpenUIPropValue where Self: OpenUIComponentType {
    public static var openUIPropType: OpenUIPropType { .component([openUIComponentName]) }
    /// A component is an element the model wrote in this component's props, never a plain value.
    public static func _openUIMake(_ value: OpenUIValue) -> Self? { nil }
    public var openUIValue: OpenUIValue { .null }
    @MainActor public static func _openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self? {
        guard case .element(let element) = value.kind, element.typeName == openUIComponentName,
              let context = scope.context(of: element) else { return nil }
        return openUIMake(context)
    }
}

extension OpenUIComponentContext {
    /// The view of a typed component (what `@OpenUIComponent` expands to): the struct made from
    /// this element's props; nothing while a required prop is missing or mistyped.
    @_documentation(visibility: internal)
    @ViewBuilder
    public func _typedView<V: View>(_ make: (OpenUIComponentContext) -> V?) -> some View {
        if let view = make(self) {
            view
                .environment(\.openUITrigger, OpenUITrigger(owner: _owner, form: node.drawnFormScope))
                .environment(\.openUIStatementId, node.element.statementId)
        } else {
            OpenUIEmpty()
        }
    }

    /// The element a typed component's value was made from (what `@OpenUIComponent` keeps in the
    /// struct, so its body draws as this element wherever the struct is drawn).
    @_documentation(visibility: internal)
    public var _owner: _OpenUIOwner { _OpenUIOwner(node: node, session: session) }
}

/// The element of a typed component's value (expansion only: `@OpenUIComponent` stores it in the
/// struct and draws the body with `_OpenUIComponentBody`). nil in a value made with the memberwise
/// initializer (a `#Preview`).
@_documentation(visibility: internal)
public struct _OpenUIOwner: Sendable, Equatable {
    let node: Node
    let session: OpenUISession

    public static func == (a: _OpenUIOwner, b: _OpenUIOwner) -> Bool { a.node === b.node && a.session === b.session }

    /// `OpenUITrigger`: react-ui Button's `triggerAction(label, formName, action)`, in `form`, with
    /// react-ui `withItemContext(action, itemContext)` applied when `itemContext` is given.
    @MainActor
    func trigger(_ label: String, _ action: OpenUIActionPlan?, validateForm: Bool, form: FormScope?, itemContext: OpenUIValue?) {
        let item = itemContext.map(itemFields)
        let validates = validateForm && (action.map { $0.action.needsFormValidation } ?? true)
        guard let action else {
            // No action: `{type: "continue_conversation", params: item}`, so params are the item's fields.
            session.press(node, label: label, action: nil, validatesForm: validates, form: form,
                          itemParams: item.map { .record($0) })
            return
        }
        let plan = item.map { action.action.withItemContext($0) } ?? action.action
        session.press(node, label: label, action: plan, validatesForm: validates, form: form)
    }

    /// react-ui `dropUndefined(itemContext)`: the fields of an object item context, absent ones
    /// dropped (none for a value that is not an object).
    private func itemFields(_ itemContext: OpenUIValue) -> [(String, OpenUIValue)] {
        guard case .object(let o) = itemContext.kind else { return [] }
        return o.entries.filter { !$0.value.isAbsent }.map { ($0.key, $0.value) }
    }
}

extension OpenUIActionPlanValue {
    /// react-ui `withItemContext(action, itemContext)` for an action plan: the `@ToAssistant` steps
    /// get `Selected item: <JSON of the fields>` appended to their context (on a new line after an
    /// existing one; a non-string context is written as JSON first); other steps are unchanged. No
    /// fields leave the plan as it is.
    func withItemContext(_ fields: [(String, OpenUIValue)]) -> OpenUIActionPlanValue {
        guard !fields.isEmpty else { return self }
        let suffix = "Selected item: " + OpenUIValue.record(fields).jsonString
        return OpenUIActionPlanValue(steps: steps.map { step in
            guard case .continueConversation(let message, let context) = step else { return step }
            guard let context, !context.isNull else { return .continueConversation(message: message, context: .string(suffix)) }
            let existing = context.stringValue ?? context.jsonString
            return .continueConversation(message: message, context: .string(existing + "\n" + suffix))
        })
    }
}

/// The body of an `@OpenUIComponent` view (expansion only): the component's own trigger, and the
/// form it is drawn in, for whatever the body draws. When a parent draws the struct itself (a typed
/// prop, a union case), it draws the element's own node, as a child in `OpenUIChildren` is: mounted,
/// observed and keyed by its identity, with `OpenUIRender` finding the components of its own props.
/// `content` runs here, after the form is known.
@_documentation(visibility: internal)
public struct _OpenUIComponentBody<Content: View>: View {
    private let owner: _OpenUIOwner?
    private let content: @MainActor () -> Content
    @Environment(\.openUIFormScope) private var form
    @Environment(\.openUIHostedNode) private var hosted

    public init(_ owner: _OpenUIOwner?, @ViewBuilder content: @escaping @MainActor () -> Content) {
        self.owner = owner; self.content = content
    }

    public var body: some View {
        if let owner, owner.node.kind == .view, hosted != ObjectIdentifier(owner.node) {
            NodeHost(node: owner.node, session: owner.session).id(owner.node.id)
        } else {
            let trigger = drawn()
            content()
                .environment(\.openUITrigger, trigger)
                .environment(\.openUIStatementId, owner?.node.element.statementId)
        }
    }

    /// The component's trigger; records the form it is drawn in (its two-way props and presses use it).
    private func drawn() -> OpenUITrigger {
        guard let owner else { return OpenUITrigger() }
        owner.node.drawnFormScope = form
        return OpenUITrigger(owner: owner, form: form)
    }
}

/// Runs an action from your own control, as react-ui Button's `triggerAction(label, formName,
/// action)`: with no action it continues with `label`; `validateForm` validates the enclosing form
/// first for a primary press. `itemContext` (an object) is react-ui `withItemContext` for an item
/// of a list (a card): the action's `@ToAssistant` steps carry `Selected item: <JSON>` in their
/// context; with no action the conversation continues with `label` and the item's fields as the
/// event's `params`.
/// A press while the message streams runs (react-lang `triggerAction`); disable the control then.
public struct OpenUITrigger: Sendable {
    let owner: _OpenUIOwner?
    /// The form presses belong to.
    let form: FormScope?

    /// A trigger with no message (previews): it runs the action's preview handler.
    public init() { owner = nil; form = nil }
    init(owner: _OpenUIOwner?, form: FormScope?) { self.owner = owner; self.form = form }

    /// The same component's trigger inside the form `scope`.
    func inForm(_ scope: FormScope) -> OpenUITrigger { OpenUITrigger(owner: owner, form: scope) }

    @MainActor
    public func callAsFunction(_ label: String, _ action: OpenUIActionPlan?, validateForm: Bool = true,
                               itemContext: OpenUIValue? = nil) {
        guard let owner else {
            action?()
            return
        }
        owner.trigger(label, action, validateForm: validateForm, form: form, itemContext: itemContext)
    }
}

extension EnvironmentValues {
    /// Runs an action from a typed component's own control (`OpenUITrigger`).
    @Entry public var openUITrigger = OpenUITrigger()
    /// react-lang `useIsStreaming`: the message is still arriving (controls are disabled).
    @Entry public var openUIIsStreaming = false
    /// react-lang `useIsQueryLoading`: a query is fetching, a refresh or invalidate of a query with data
    /// included. For a placeholder while there is no data yet, check this and that the data is empty.
    @Entry public var openUIQueryLoading = false
    /// react-lang `useRendererQuery()`: query loading, the failed queries, `retry()` and `refresh`.
    @Entry public var openUIQuery = OpenUIQueryState(isLoading: false, errors: [], retry: {})
    /// The statement the component's element was written in (react-lang's `statementId` render
    /// prop: `input = Input("Email")` gives `"input"`); nil for an element written inline and
    /// outside a message. A key for state of a component with no name prop:
    /// `OpenUIFormField(statementId ?? label, value: $value)`, `OpenUIForm(statementId ?? "form")`.
    @Entry public var openUIStatementId: String? = nil
    /// The form the views here are drawn in (react-lang FormNameContext): the nearest `OpenUIForm`
    /// or library Form component; nil outside a form.
    @Entry var openUIFormScope: FormScope? = nil
    /// The name `OpenUIForm` gives the views inside it (`openUIFormName` reads it).
    @Entry var openUIFormNameValue: String? = nil
    /// The name of the form the views here are drawn in (react-lang `useFormName()`): the innermost
    /// `OpenUIForm` or library Form component; nil outside a form. Read-only:
    /// `@Environment(\.openUIFormName) private var formName`.
    public var openUIFormName: String? { openUIFormNameValue }
    /// The node whose view is being drawn (set by its NodeHost): a typed component's body draws as
    /// itself there, and through its node anywhere else.
    @Entry var openUIHostedNode: ObjectIdentifier? = nil
}

// MARK: Registration

/// react-lang `componentGroups`: components the prompt lists together under a heading, with notes
/// for the model (usage patterns): `OpenUIGroup("Forms", [SeatPicker.self], notes: ["Wrap fields in a Form."])`.
public struct OpenUIGroup {
    public let name: String
    public let components: [any OpenUIComponentType.Type]
    public let notes: [String]

    public init(_ name: String, _ components: [any OpenUIComponentType.Type], notes: [String] = []) {
        self.name = name; self.components = components; self.notes = notes
    }

    var group: OpenUIComponentGroup {
        OpenUIComponentGroup(name: name, components: components.map { $0.openUIComponentName }, notes: notes)
    }
}

extension OpenUILibrary {
    /// A library of your components, groups, functions, actions and tools (react-lang
    /// `createLibrary`). The lists are in prompt order. Build it once (a `static let`).
    /// - `root`: the component the model's `root = ...` must use.
    /// - `componentGroups`: headings and notes the prompt lists components under.
    /// - `tools`: the tools the model may call with `Query` and `Mutation` (`@OpenUITool`),
    ///   exported in the spec's `tools`; answer each with `.openUITool(T.self) { ... }`.
    ///
    /// A wrong definition is a programming mistake and stops the app with
    /// `OpenUILibrary: <reason>`: two components with one name, a group naming a component the
    /// library does not have, a function or action name that clashes, a tool taking or returning a
    /// component or an action. `try OpenUILibrary.validated(...)` throws the reason instead.
    public init(root: any OpenUIComponentType.Type, components: [any OpenUIComponentType.Type],
                componentGroups: [OpenUIGroup] = [], functions: [any OpenUIFunctionType.Type] = [],
                actions: [any OpenUIActionType.Type] = [], tools: [any OpenUIToolType.Type] = []) {
        self = Self.orStop { () throws(OpenUILibraryError) -> OpenUILibrary in
            try Self.validated(root: root, components: components, componentGroups: componentGroups,
                               functions: functions, actions: actions, tools: tools)
        }
    }

    /// `OpenUILibrary(root:components:...)` that throws `OpenUILibraryError` with the reason
    /// instead of stopping the app: for tests and libraries assembled at run time.
    public static func validated(root: any OpenUIComponentType.Type, components: [any OpenUIComponentType.Type],
                                 componentGroups: [OpenUIGroup] = [], functions: [any OpenUIFunctionType.Type] = [],
                                 actions: [any OpenUIActionType.Type] = [],
                                 tools: [any OpenUIToolType.Type] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        try OpenUILibrary(components: components.map { $0.openUIComponent }, root: root.openUIComponent.name,
                                 typedFunctions: functions.map { $0.openUIFunction }, actions: actions.map { $0.openUIAction },
                                 tools: tools.map { $0.openUITool },
                                 componentGroups: componentGroups.map(\.group))
    }

    /// react-lang `library.extend({components: {add}, ...})`: this library plus your components,
    /// groups, functions, actions and tools, with the same parameters as `init`. Groups follow the
    /// library's own, as given: a group with a name the library already has is a second group of
    /// that name, as in `init` (react-lang keeps `componentGroups` as written). The root stays.
    /// A component name the library already has (react-lang `add`), or any mistake `init` rejects,
    /// stops the app with `OpenUILibrary: <reason>`. `try library.validatedExtend(...)` throws instead.
    public func extend(components: [any OpenUIComponentType.Type] = [], componentGroups: [OpenUIGroup] = [],
                       functions: [any OpenUIFunctionType.Type] = [], actions: [any OpenUIActionType.Type] = [],
                       tools: [any OpenUIToolType.Type] = []) -> OpenUILibrary {
        Self.orStop { () throws(OpenUILibraryError) -> OpenUILibrary in
            try validatedExtend(components: components, componentGroups: componentGroups, functions: functions,
                                actions: actions, tools: tools)
        }
    }

    /// `extend(...)` that throws `OpenUILibraryError` with the reason instead of stopping the app.
    public func validatedExtend(components: [any OpenUIComponentType.Type] = [], componentGroups: [OpenUIGroup] = [],
                                functions: [any OpenUIFunctionType.Type] = [], actions: [any OpenUIActionType.Type] = [],
                                tools: [any OpenUIToolType.Type] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        let definitions = components.map { $0.openUIComponent }
        var seen = Set(storage.registered.map(\.name))
        for c in definitions where !seen.insert(c.name).inserted {
            throw OpenUILibraryError("Component \"\(c.name)\" is already in the library; give it another name")
        }
        return try adding(definitions, functions: functions.map { $0.openUIFunction }, actions: actions.map { $0.openUIAction },
                          tools: tools.map { $0.openUITool }, groups: componentGroups.map(\.group))
    }

    /// The message a rejected definition stops the app with.
    static func stopMessage(_ error: OpenUILibraryError) -> String { "OpenUILibrary: \(error.description)" }

    /// Runs `build`; a rejected definition stops the app with `stopMessage`.
    static func orStop(_ build: () throws(OpenUILibraryError) -> OpenUILibrary) -> OpenUILibrary {
        do { return try build() } catch { preconditionFailure(stopMessage(error)) }
    }
}
