// Typed components: a SwiftUI view struct with one attribute. `@OpenUIComponent` reads the struct's
// stored properties (order, type, initial value, `///` comment) and expands to
// `OpenUIComponentDefinition._typedComponent`, `OpenUIProp._typed` and the typed reads of
// `OpenUIComponentContext`. Swift types map to prop types through `OpenUIPropValue`
// (Typed/PropValues.swift), an ordinary protocol. Types the model writes as data take
// `@OpenUIModel`: on a struct a named model (react-lang `defineComponent` whose component its parent
// reads, as react-ui's chart Series), with `(.inline)` an object type (`z.object`), on an enum a
// union (`z.union`).
import SwiftUI

/// Makes a SwiftUI `View` struct a component the model can use (react-lang `defineComponent`).
/// Types the model writes as data (object types, unions) take `@OpenUIModel`; on any other type
/// this attribute is a compile error.
///
/// ```swift
/// /// Stars out of max.                       ← the description the model reads
/// @OpenUIComponent
/// struct Rating: View {
///     var value: Double                       // required: the model must write it
///     var max: Int = 5                        // optional; 5 when the model leaves it out
///     var label: String?                      // optional
///     var body: some View { ... }
/// }
/// ```
///
/// Stored properties are the props, in declaration order (the order the model writes arguments
/// in: add new ones at the end). A `///` comment on the struct or a property is sent to the model.
/// `@State`, `@Environment` and other wrapped properties, `private` and computed properties, and
/// `let` constants with a value are not props. `@OpenUIBinding var x: T` is a two-way prop
/// (`$binding<T>`); `OpenUIFormField` makes it a form field.
///
/// The component's name is the type's name; `@OpenUIName("Text")` gives another.
@attached(member, names: named(openUIComponent), named(openUIMake), named(_openUIOwner))
@attached(memberAttribute)
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue, names: named(init(openUI:)))
public macro OpenUIComponent() =
    #externalMacro(module: "OpenUIMacros", type: "OpenUIComponentMacro")

/// Expansion only: `@OpenUIComponent` puts it on the view's `body`, which then draws as the element
/// the struct was made from (`_OpenUIComponentBody`).
@_documentation(visibility: internal)
@attached(body)
public macro _OpenUIBody() = #externalMacro(module: "OpenUIMacros", type: "OpenUIBodyMacro")

/// Makes a type the model writes as data, not a drawn view, usable as a prop type.
///
/// - On a struct: a named model (react-lang `defineComponent` whose parent reads its props, as
///   react-ui's chart `Series`): `@OpenUIModel struct Series { var name: String; var values: [Double] }`
///   is listed in the prompt like a component, `Series(name: string, values: number[])`, and the
///   model writes `Series("Sales", [1, 2])`. A prop `var series: [Series]` gets the structs: read
///   their fields (`series[0].values`). It may hold `OpenUIChildren` and component types (a
///   `TabItem` with its `content`); it draws nothing itself. Register it in the library with the
///   components.
/// - `@OpenUIModel(.inline)` on a struct: an object type (`z.object`), written inline:
///   `@OpenUIModel(.inline) struct ImageRef { var src: String; var alt: String? }` prints
///   `{src: string, alt?: string}`. Not registered. Tool and action data are inline objects.
/// - On an enum: a union (`z.union`), one case per type, in case order:
///   `@OpenUIModel enum TripItem { case flight(FlightCard); case hotel(HotelCard) }` prints
///   `FlightCard | HotelCard`. A case may hold another union: its cases join this one in the
///   prompt. Draw the case you get with `switch`.
///
/// The stored properties are the fields, read as a component's props are (order, optional,
/// defaults, `///` comments).
@attached(member, names: named(openUIComponent), named(openUIMake), named(openUIPropType), named(openUIDecode),
          named(init(openUIValue:)), named(openUIValue), named(openUITypeName))
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue, OpenUIBindable, names: named(init(openUI:)),
          named(init(openUIValue:)), named(openUIValue), named(openUIEmpty))
public macro OpenUIModel() = #externalMacro(module: "OpenUIMacros", type: "OpenUIModelMacro")

/// `@OpenUIModel(.inline)`: an object type written inline (see `OpenUIModel()`).
@attached(member, names: named(openUIComponent), named(openUIMake), named(openUIPropType), named(openUIDecode),
          named(init(openUIValue:)), named(openUIValue), named(openUITypeName))
@attached(extension, conformances: OpenUIComponentType, OpenUIPropValue, OpenUIBindable, names: named(init(openUI:)),
          named(init(openUIValue:)), named(openUIValue), named(openUIEmpty))
public macro OpenUIModel(_ kind: OpenUIModelKind) = #externalMacro(module: "OpenUIMacros", type: "OpenUIModelMacro")

/// The argument of `@OpenUIModel(.inline)`.
public enum OpenUIModelKind: Sendable {
    /// An object type the model writes inline (`{src: "...", alt: "..."}`), not a named model.
    case inline
}

/// The name the model sees, always given (a letter or _, then letters, digits or _):
/// - on a component or a named model: its name (`@OpenUIName("Text") @OpenUIComponent struct OIUText`);
/// - on an action or function: the name the model calls (`@OpenUIName("Range") @OpenUIFunction struct
///   RangeOf` is `@Range(...)`); on a tool its name instead of the snake_case one
///   (`@OpenUIName("find_flights") @OpenUITool struct SearchFlights`; letters, digits, `_`, `.`, `-`);
/// - on a prop, or a param of an action, function or tool: its name (`@OpenUIName("body") var
///   bodyText: String?`, a name Swift cannot use; the model writes it by position as usual);
/// - on an inline object, a union or a choice enum: the prompt prints the type by this name
///   instead of inline (lang-core `tagSchemaId`: `background?: Color`, `children: Node[]`), and the
///   spec holds it once in `$defs`. Without it a type prints inline.
/// A choice's wire values are its cases' raw values.
/// A named choice enum also takes `@OpenUIModel` (`@OpenUIName("Color") @OpenUIModel enum Color:
/// String, OpenUIChoice`), which writes the name into the type: an attribute that may go on a
/// property cannot add members to a type in Swift.
@attached(peer)
public macro OpenUIName(_ name: String) = #externalMacro(module: "OpenUIMacros", type: "OpenUINameMacro")

/// A type `@OpenUIComponent` made into a component (or written by hand).
public protocol OpenUIComponentType {
    /// The builder definition: register the type with `OpenUILibrary(components:)` or `extend`.
    static var openUIComponent: OpenUIComponentDefinition { get }
    /// The value for one element: nil when a required prop is missing or mistyped (the renderer
    /// then draws nothing for it).
    @MainActor init?(openUI context: OpenUIComponentContext)
}

/// A component type is a prop type: `var flights: [FlightCard]` takes FlightCard children only,
/// each built from its element's props (draw them in order, `ForEach`).
extension OpenUIPropValue where Self: OpenUIComponentType {
    public static var openUIPropType: OpenUIPropType { .component([openUIComponent.name]) }
    /// A component is an element the model wrote in this component's props, never a plain value.
    public init?(openUIValue: OpenUIValue) { return nil }
    public var openUIValue: OpenUIValue { .null }
    @MainActor public static func openUIDecode(_ value: OpenUIValue, in scope: OpenUIValueScope) -> Self? {
        guard case .element(let element) = value.kind, element.typeName == openUIComponent.name,
              let context = scope.context(of: element) else { return nil }
        return Self(openUI: context)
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
                .environment(\.openUIField, fieldIfFormField)
                .environment(\.openUIFieldError, fieldIfFormField?.error)
                .environment(\.openUITrigger, OpenUITrigger(owner: _owner, form: node.drawnFormScope))
                .environment(\.openUIStatementId, node.element.statementId)
        } else {
            OpenUIEmpty()
        }
    }

    /// `field` for a `.formField` component, nil (without registering a read) for others.
    var fieldIfFormField: OpenUIFieldContext? {
        guard case .formField? = node.role else { return nil }
        return field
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

    /// `OpenUITrigger`: react-ui Button's `triggerAction(label, formName, action)`, in `form`.
    @MainActor
    func trigger(_ label: String, _ action: OpenUIActionPlan?, validateForm: Bool, form: FormScope?) {
        let validates = validateForm && (action.map { $0.action.needsFormValidation } ?? true)
        session.press(node, label: label, action: action?.action, validatesForm: validates, includesForm: true,
                      form: form, runKey: action?.runKey)
    }
}

/// The body of an `@OpenUIComponent` view (expansion only): the component's own trigger, and the
/// form it is drawn in, for whatever the body draws, also when a parent draws the struct itself
/// (a typed prop, a union case). `content` runs here, after the form is known.
@_documentation(visibility: internal)
public struct _OpenUIComponentBody<Content: View>: View {
    private let owner: _OpenUIOwner?
    private let content: @MainActor () -> Content
    @Environment(\.openUIFormScope) private var form

    public init(_ owner: _OpenUIOwner?, @ViewBuilder content: @escaping @MainActor () -> Content) {
        self.owner = owner; self.content = content
    }

    public var body: some View {
        let trigger = drawn()
        return content()
            .environment(\.openUITrigger, trigger)
            .environment(\.openUIStatementId, owner?.node.element.statementId)
    }

    /// The component's trigger; records the form it is drawn in (its two-way props and presses use it).
    private func drawn() -> OpenUITrigger {
        guard let owner else { return OpenUITrigger() }
        owner.node.drawnFormScope = form
        return OpenUITrigger(owner: owner, form: form)
    }
}

/// Runs an action from a control you draw yourself, as react-ui Button does
/// (`triggerAction(label, formName, action)`): `@Environment(\.openUITrigger) private var trigger`,
/// then `trigger(title, onPress)`.
/// - With no action (the model wrote none) the press continues the conversation with `label`.
/// - `validateForm` (default true): validate the enclosing form first and stop when a field fails,
///   when the action talks to the assistant, runs a mutation or is a library action, or when there
///   is no action (react-ui's primary Button). Pass false for a secondary control.
/// - The press carries the enclosing form's name and state (the `OpenUIForm` around the control, else
///   the form the component is drawn in). Ignored while the message streams.
/// - Outside a message (a `#Preview`) it runs the action's preview handler (`OpenUIActionPlan { ... }`).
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
    public func callAsFunction(_ label: String, _ action: OpenUIActionPlan?, validateForm: Bool = true) {
        guard let owner else {
            action?()
            return
        }
        owner.trigger(label, action, validateForm: validateForm, form: form)
    }
}

extension EnvironmentValues {
    /// The form field of a component written by hand with the role `.formField` and drawn with
    /// `_typedView` (its label, error, `validate`, `focusChanged`); nil in other components and
    /// outside a message.
    @Entry public var openUIField: OpenUIFieldContext? = nil
    /// The validation message of a builder form field component (the role `.formField`), nil when
    /// valid (or not a form field).
    @Entry public var openUIFieldError: String? = nil
    /// Runs an action from a typed component's own control (`OpenUITrigger`).
    @Entry public var openUITrigger = OpenUITrigger()
    /// react-lang `useIsStreaming`: the message is still arriving (controls are disabled).
    @Entry public var openUIIsStreaming = false
    /// The statement the component's element was written in (react-lang's `statementId` render
    /// prop: `input = Input("Email")` gives `"input"`); nil for an element written inline and
    /// outside a message. A key for state of a component with no name prop:
    /// `OpenUIFormField(statementId ?? label, value: $value)`, `OpenUIForm(statementId ?? "form")`.
    @Entry public var openUIStatementId: String? = nil
    /// The form the views here are drawn in (react-lang FormNameContext): the nearest `OpenUIForm`
    /// or library Form component; nil outside a form.
    @Entry var openUIFormScope: FormScope? = nil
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
        OpenUIComponentGroup(name: name, components: components.map { $0.openUIComponent.name }, notes: notes)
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
    /// component or an action. `validated(...)` takes the same parameters and throws instead (tests,
    /// libraries assembled at run time).
    public init(root: any OpenUIComponentType.Type, components: [any OpenUIComponentType.Type],
                componentGroups: [OpenUIGroup] = [], functions: [any OpenUIFunctionType.Type] = [],
                actions: [any OpenUIActionType.Type] = [], tools: [any OpenUIToolType.Type] = []) {
        self = Self.orStop { () throws(OpenUILibraryError) -> OpenUILibrary in
            try Self.validated(root: root, components: components, componentGroups: componentGroups,
                               functions: functions, actions: actions, tools: tools)
        }
    }

    /// `OpenUILibrary(root:components:...)` that throws the reason instead of stopping the app.
    public static func validated(root: any OpenUIComponentType.Type, components: [any OpenUIComponentType.Type],
                                 componentGroups: [OpenUIGroup] = [], functions: [any OpenUIFunctionType.Type] = [],
                                 actions: [any OpenUIActionType.Type] = [],
                                 tools: [any OpenUIToolType.Type] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        if root.openUIComponent.view == nil {
            throw OpenUILibraryError("The root \"\(root.openUIComponent.name)\" is an @OpenUIModel, which draws nothing; the root is an @OpenUIComponent")
        }
        return try OpenUILibrary(components: components.map { $0.openUIComponent }, root: root.openUIComponent.name,
                          typedFunctions: functions.map { $0.openUIFunction }, actions: actions.map { $0.openUIAction },
                          tools: tools.map { $0.openUITool }, componentGroups: OpenUIComponentGroup.merging(componentGroups.map(\.group)))
    }

    /// react-lang `library.extend({components: {add}, ...})`: this library plus your components,
    /// groups, functions, actions and tools, with the same parameters as `init`. A group with a
    /// name the library already has (a component library's "Forms") adds its components and notes to that
    /// group; other groups follow the library's. The root stays. Each call builds a new library:
    /// build it once (`static let library = componentLibrary.extend(components: [FlightCard.self])`),
    /// not in a view's `body`.
    /// The model may use your components where a prop takes any component (Stack's children,
    /// `OpenUIChildren` props); containers with a fixed list of child types (react-ui's Card,
    /// FormControl's input) keep their list.
    ///
    /// A component name the library already has (react-lang `add`), or any mistake `init` rejects,
    /// stops the app with `OpenUILibrary: <reason>`; `validatedExtend(...)` throws instead.
    public func extend(components: [any OpenUIComponentType.Type] = [], componentGroups: [OpenUIGroup] = [],
                       functions: [any OpenUIFunctionType.Type] = [], actions: [any OpenUIActionType.Type] = [],
                       tools: [any OpenUIToolType.Type] = []) -> OpenUILibrary {
        Self.orStop { () throws(OpenUILibraryError) -> OpenUILibrary in
            try validatedExtend(components: components, componentGroups: componentGroups, functions: functions,
                                actions: actions, tools: tools)
        }
    }

    /// `extend(...)` that throws the reason instead of stopping the app.
    public func validatedExtend(components: [any OpenUIComponentType.Type] = [], componentGroups: [OpenUIGroup] = [],
                                functions: [any OpenUIFunctionType.Type] = [], actions: [any OpenUIActionType.Type] = [],
                                tools: [any OpenUIToolType.Type] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        let groups = componentGroups.map(\.group)
        let definitions = components.map { $0.openUIComponent }
        var seen = Set(storage.registered.map(\.name))
        for c in definitions where !seen.insert(c.name).inserted {
            throw OpenUILibraryError("Component \"\(c.name)\" is already in the library; give it another name")
        }
        return try adding(definitions, functions: functions.map { $0.openUIFunction }, actions: actions.map { $0.openUIAction },
                          tools: tools.map { $0.openUITool }, groups: groups)
    }

    /// `extend` for builder components (`OpenUIComponentDefinition(name:props:view:)`); a component
    /// with a name already present replaces it (a library's own look of a built-in). A definition
    /// the library rejects stops the app with `OpenUILibrary: <reason>`. Build the library once (a `static let`).
    @_spi(OpenUIBuilder) public func extend(definitions components: [OpenUIComponentDefinition]) -> OpenUILibrary {
        Self.orStop { () throws(OpenUILibraryError) -> OpenUILibrary in try adding(components) }
    }

    /// The message a rejected definition stops the app with.
    static func stopMessage(_ error: OpenUILibraryError) -> String { "OpenUILibrary: \(error.description)" }

    /// Builds with `build`; a rejected definition stops the app with `stopMessage`.
    static func orStop(_ build: () throws(OpenUILibraryError) -> OpenUILibrary) -> OpenUILibrary {
        do { return try build() } catch { preconditionFailure(stopMessage(error)) }
    }
}
