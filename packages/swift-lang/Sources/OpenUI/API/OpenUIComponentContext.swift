// react-lang's ComponentRenderProps (`props`, `renderNode`) and hooks (useTriggerAction,
// useStateField, useFormValidation, useIsStreaming, useIsQueryLoading, useFormName) as one value a
// component's view receives. Every accessor is total: a missing or mistyped prop reads nil.
import SwiftUI

/// What a component's view gets: its evaluated props, its children, and the runtime's services.
/// Reads made here register what the view depends on, so it redraws only when those change.
/// What `@OpenUIComponent` expansions and component libraries read; not for apps.
@MainActor
@_documentation(visibility: internal)
public struct OpenUIComponentContext {
    let node: Node
    let session: OpenUISession
    let collector: RenderCollector?
    /// Props the parent replaced for this render (`child(_:overrides:)`).
    let overrides: [String: OpenUIValue]
    /// The size-limit reports of the view being rendered (shared with its parts' contexts).
    let reports: LimitReports?
    /// The label of the enclosing FormControl (react-ui passes it to the input for accessibility).
    let fieldLabel: String?
    /// The theme's colours for the current appearance.
    public let colors: OpenUITheme.Colors
    /// The whole theme (typography, spacing, radii).
    public let theme: OpenUITheme

    init(node: Node, session: OpenUISession, collector: RenderCollector?, theme: OpenUITheme, colors: OpenUITheme.Colors,
         overrides: [String: OpenUIValue] = [:], reports: LimitReports? = nil, fieldLabel: String? = nil) {
        self.node = node; self.session = session; self.collector = collector; self.theme = theme; self.colors = colors
        self.overrides = overrides; self.reports = reports; self.fieldLabel = fieldLabel
    }

    /// A context for another node of this render (a part, a child read for its props).
    private func sharing(_ node: Node) -> OpenUIComponentContext {
        OpenUIComponentContext(node: node, session: session, collector: collector, theme: theme, colors: colors,
                               reports: reports)
    }

    /// The component's name.
    public var typeName: String { node.typeName }


    // MARK: Props

    /// A prop's evaluated value; a `$binding` reads its variable. Null when absent (and for an
    /// explicit null: tell them apart with `has(_:)`). A prop the parent overrides
    /// (`child(_:overrides:)`) reads the override.
    public func value(_ prop: String) -> OpenUIValue {
        if let o = overrides[prop] { return o }
        _ = node.content
        guard let v = node.values[prop] else { return .null }
        if case .binding(let b) = v.kind { return session.values.read(b.target) ?? .null }
        return v
    }

    /// A string prop (nil for other types).
    public func string(_ prop: String) -> String? { value(prop).stringValue }
    /// A finite number prop (nil for other types, NaN and infinities).
    public func number(_ prop: String) -> Double? { value(prop).numberValue.flatMap { $0.isFinite ? $0 : nil } }
    /// A boolean prop.
    public func bool(_ prop: String) -> Bool? { value(prop).boolValue }
    /// An action prop.
    public func action(_ prop: String) -> OpenUIActionPlanValue? {
        if case .action(let plan) = value(prop).kind { return plan }
        return nil
    }

    /// Whether the model passed the prop, an explicit `null` included (react's `"id" in props`).
    /// A prop with a declared default counts as passed (lang-core fills it in); an overridden prop
    /// is passed.
    public func has(_ prop: String) -> Bool {
        if overrides[prop] != nil { return true }
        _ = node.content
        return node.has(prop)
    }

    // MARK: Children

    /// react-lang `renderNode(props[prop])`: the prop's components and scalars, drawn in order.
    public func children(_ prop: String) -> OpenUIChildren { OpenUIChildren(entries(prop)) }

    /// The prop's components and scalars in order (nested arrays flattened; null and objects left out).
    public func entries(_ prop: String) -> [OpenUIEntry] { items(prop).flatMap { $0 } }

    /// The prop's entries grouped by top-level item: one group per array element (empty for a null),
    /// or one group for a single component. Use it to keep rows aligned (table cells, list rows).
    public func items(_ prop: String) -> [[OpenUIEntry]] {
        guard let slot = node.slot(prop) else { return [] }
        let session = self.session
        return slot.map { group in group.compactMap { OpenUIEntry($0, session: session) } }
    }

    /// The first component in a prop (a FormControl's input).
    public func child(_ prop: String) -> OpenUIChild? {
        for case .child(let c) in entries(prop) { return c }
        return nil
    }

    /// `child` drawn with some props replaced (react-ui `withProps`: a card draws its chart at
    /// height 180, its ListBlock small). The child's own view reads the overrides through
    /// `value(_:)` and the typed reads. The child keeps its identity: changing the overrides
    /// redraws it, never remounts it. Data props only; a slot is not replaced.
    public func child(_ child: OpenUIChild, overrides: [String: OpenUIValue]) -> OpenUIChild {
        OpenUIChild(node: child.node, session: session, overrides: child.overrides.merging(overrides) { $1 })
    }

    /// The components and scalars held in a plain-object prop at a dotted path
    /// (`entries(at: "footer.button")` for react-ui CompositeCardItem's `footer: {price, button}`),
    /// in order. Only paths whose declared type holds components (`.component`, arrays or unions of
    /// them, inside `.object` props) are walked; those components are children like any other
    /// (mounted when drawn, reported to an observer).
    public func entries(at path: String) -> [OpenUIEntry] {
        if !path.contains(".") { return entries(path) }
        _ = node.content
        let session = self.session
        return (node.content.objectSlot(path) ?? []).compactMap { OpenUIEntry($0, session: session) }
    }

    /// `entries(at:)` drawn in order, as `children(_:)`.
    public func children(at path: String) -> OpenUIChildren { OpenUIChildren(entries(at: path)) }

    /// The first component at a dotted path in a plain-object prop (`child(at: "footer.button")`).
    public func child(at path: String) -> OpenUIChild? {
        for case .child(let c) in entries(at: path) { return c }
        return nil
    }

    /// The context of a child component, to read the props of a part this view draws.
    public func context(of child: OpenUIChild) -> OpenUIComponentContext {
        OpenUIComponentContext(node: child.node, session: session, collector: collector, theme: theme, colors: colors,
                               overrides: child.overrides, reports: reports)
    }

    /// The contexts of the components in a prop, for parts this view draws itself (a ListBlock's
    /// items, a Table's columns, a chart's series). Reads through them count as this view's.
    public func parts(_ prop: String) -> [OpenUIComponentContext] {
        guard let slot = node.slot(prop) else { return [] }
        return slot.flatMap { $0 }.compactMap { entry in
            guard case .child(let n) = entry else { return nil }
            return sharing(n)
        }
    }

    // MARK: Bindings (react-lang useStateField with a `$binding` prop)

    /// A two-way binding to the prop's `$variable`; nil when the prop is not bound.
    public func binding(_ prop: String) -> Binding<OpenUIValue>? {
        guard let v = node.data(prop), case .binding(let b) = v.kind else { return nil }
        let values = session.values, session = self.session
        _ = values.read(b.target)
        return Binding(get: { values.get(b.target) ?? .null }, set: { session.writeBinding(b, $0) })
    }

    public func stringBinding(_ prop: String) -> Binding<String>? {
        binding(prop).map { b in Binding(get: { b.wrappedValue.isNull ? "" : b.wrappedValue.displayString }, set: { b.wrappedValue = .string($0) }) }
    }

    public func numberBinding(_ prop: String) -> Binding<Double>? {
        binding(prop).map { b in Binding(get: { b.wrappedValue.numberValue ?? 0 }, set: { b.wrappedValue = .number($0) }) }
    }

    public func boolBinding(_ prop: String) -> Binding<Bool>? {
        binding(prop).map { b in Binding(get: { b.wrappedValue.boolValue ?? false }, set: { b.wrappedValue = .bool($0) }) }
    }

    // MARK: Forms

    /// This component's field, for a component whose role is `.formField`.
    public var field: OpenUIFieldContext? {
        guard case .formField? = node.role else { return nil }
        let node = self.node, session = self.session
        let name = session.fieldName(node)
        let text = session.fieldText(node, tracked: true)
        let field = OpenUIFieldContext(
            name: name,
            isRequired: session.fieldRules(node)[key: "required"]?.boolValue == true,
            error: session.forms.error(scope: node.drawnFormScope, field: name),
            currentText: text,
            value: Binding(get: { session.fieldValue(node, tracked: false) }, set: { session.edit(node, $0) }),
            text: Binding(get: { session.fieldText(node, tracked: false) }, set: { session.edit(node, .string($0)) }),
            label: fieldLabel,
            focus: { session.focusChanged(node, focused: $0) },
            writeDefault: { session.writeFieldDefault(node, $0) },
            check: { session.validateField(node, $0) },
            writeIn: { session.edit(node, $0, formName: $1) },
            readIn: { session.storedFieldValue(node, formName: $0) })
        collector?.field = field
        return field
    }

    /// The validation message of a field component among this view's children (react-ui
    /// FormControl reads `formValidation.errors[fieldName]`).
    public func fieldError(for child: OpenUIChild) -> String? {
        guard case .formField? = child.node.role else { return nil }
        // The child draws inside this view: in this component's own form (a library Form), else in
        // the form this component is drawn in.
        return session.forms.error(scope: node.ownFormScope ?? node.drawnFormScope, field: session.fieldName(child.node))
    }

    /// react-lang `useFormName`: the name of the form this component is drawn in, nil outside a form.
    public var formName: String? { session.formName(node.drawnFormScope) }

    /// react-lang `useStateField(name, initial)` for a component that keeps a value in the
    /// message's state under a fixed name (react-ui Modal's `open`): the value stored under `name`
    /// in the enclosing form's entry (or at page level), else `initial`. Setting it stores
    /// `{"value": ...}` there as a user change (one `onStateUpdate`). For a prop bound to a
    /// `$variable` use `binding(_:)` first (react-lang's reactive branch):
    /// `ctx.binding("open") ?? ctx.stateField("open", initial: ctx.value("open"))`.
    /// The calling view depends on the stored value.
    public func stateField(_ name: String, initial: OpenUIValue) -> Binding<OpenUIValue> {
        let session = self.session, node = self.node
        _ = session.stateFieldValue(node, name: name, tracked: true)
        return Binding(get: { session.stateFieldValue(node, name: name, tracked: false) ?? initial },
                       set: { session.writeStateField(node, name: name, $0) })
    }

    // MARK: Actions

    /// react-lang `useTriggerAction`: what a press of this control does. Call `press()` from the
    /// control's action. With no action, a press continues the conversation with `label`.
    /// - `validatesForm`: validate the enclosing form first and stop if a field fails.
    /// - `includesForm`: send the form's name and state (false: the page state, as a ListItem does).
    /// - `formName`: send this form's name and state instead of the enclosing form's (react-ui
    ///   EditableTable `triggerAction("Save Changes", tableName)`).
    /// - `itemContext`: react-ui `withItemContext` for a card in a list: an object (keys the model
    ///   did not write left out; an explicit null kept) appended as `Selected item: <JSON>` to the
    ///   context of every `@ToAssistant` step (`OpenUIActionPlanValue.withContext`). With no action the
    ///   press sends `continue_conversation` whose params are the item context itself.
    public func press(label: String, action: OpenUIActionPlanValue?, validatesForm: Bool = false, includesForm: Bool = true,
                      formName: String? = nil, itemContext: OpenUIValue? = nil) -> OpenUIPress {
        let node = self.node, session = self.session
        let press = OpenUIPress(label: label) {
            session.press(node, label: label, action: action, validatesForm: validatesForm, includesForm: includesForm,
                          form: node.drawnFormScope, formName: formName, itemContext: itemContext)
        }
        collector?.presses.append(press)
        return press
    }

    // MARK: Errors

    /// Reports a cap this component applied itself (one its props' `OpenUIPropLimit`s cannot
    /// express, such as cells across two props): a `size-limit` error through `onError`, as the
    /// renderer's own caps. Reported once per component and prop per render; a render that no
    /// longer calls it withdraws it. Errors are published after the stream ends, as all errors.
    public func reportLimit(prop: String, kept: Int, total: Int) {
        guard total > kept else { return }
        reports?.add(OpenUIError(source: .runtime, code: .sizeLimit,
                                 message: "\(node.typeName).\(prop) has \(total) items; the first \(max(0, kept)) are shown",
                                 component: node.typeName, path: prop, hint: "Pass less data to \(node.typeName)"))
    }

    /// Reports that the prop holds a value of the wrong type for this view (`expected`: what it
    /// needed, as the signature writes it): a `type-mismatch` error through `onError`, so a value
    /// the view cannot use is not dropped silently. Use it for values the parser cannot check
    /// (state, query results); the parser already reports mistyped literals. Same rules as
    /// `reportLimit`: once per component and prop per render, withdrawn by a render that no longer
    /// reports it, published after the stream ends. `@OpenUIComponent` views report through it.
    public func reportTypeMismatch(prop: String, expected: String) {
        let actual = Self.typeName(value(prop))
        reports?.add(OpenUIError(source: .runtime, code: .typeMismatch,
                                 message: "\(node.typeName).\(prop) expects \(expected) but got \(actual); it is not used",
                                 component: node.typeName, path: prop,
                                 hint: "Pass \(expected) to \(node.typeName).\(prop)"))
    }

    /// The language's name for a value's type (lang-core `jsType`).
    static func typeName(_ value: OpenUIValue) -> String {
        if value.isNull { return "null" }
        if value.stringValue != nil { return "string" }
        if value.numberValue != nil { return "number" }
        if value.boolValue != nil { return "boolean" }
        if value.arrayValue != nil { return "array" }
        if case .action = value.kind { return "action" }
        return "object"
    }

    // MARK: Runtime state

    /// react-lang `useIsStreaming`: the message is still arriving (disable controls).
    public var isStreaming: Bool { session.isStreaming }

    /// react-lang `useIsQueryLoading` and the query errors.
    public var query: OpenUIQueryState { session.query }

    /// Fetches failed queries again.
    public func retryQueries() { session.retryQueries() }
}

/// One entry of a prop that holds components: a scalar drawn as text, or a component.
public enum OpenUIEntry {
    case scalar(OpenUIValue)
    case child(OpenUIChild)

    /// Stable `ForEach` keys for a list of entries: a component by its node identity (it keeps its
    /// state while the list streams), a scalar by its position.
    @MainActor
    public static func keyed(_ entries: [OpenUIEntry]) -> [(key: Int, entry: OpenUIEntry)] {
        entries.enumerated().map { i, entry in
            if case .child(let c) = entry { return (c.node.id, entry) }
            return (-(i + 1), entry)
        }
    }

    @MainActor
    init?(_ entry: SlotEntry, session: OpenUISession?) {
        switch entry {
        case .scalar(let v): self = .scalar(v)
        case .child(let n): self = .child(OpenUIChild(node: n, session: session))
        case .other: return nil
        }
    }
}

/// A child component: put it in your view to draw it.
@MainActor
public struct OpenUIChild: View {
    let node: Node
    /// The message's session (to build a typed component from the child: `component(_:)`).
    let session: OpenUISession?
    /// Props replaced for its view (`OpenUIComponentContext.child(_:overrides:)`).
    let overrides: [String: OpenUIValue]

    init(node: Node, session: OpenUISession?, overrides: [String: OpenUIValue] = [:]) {
        self.node = node; self.session = session; self.overrides = overrides
    }

    /// The component's name.
    public var typeName: String { node.typeName }

    /// The child as the typed component `T` when it is one (OIU Popover's rewrite of its children by
    /// type): `if let icon = child.component(Icon.self) { ... icon.name ... }`. nil for another
    /// component, while a required prop is missing, and outside a message.
    public func component<T: OpenUIComponentType>(_ type: T.Type) -> T? {
        guard let session, node.typeName == T.openUIComponent.name else { return nil }
        // The struct reads its props only; its body reads the theme from the environment.
        return T(openUI: OpenUIComponentContext(node: node, session: session, collector: nil, theme: .default,
                                                colors: OpenUITheme.default.light))
    }

    /// The component instance's identity (stable while the message streams).
    public var nodeID: OpenUINodeID { OpenUINodeID(raw: node.id) }

    /// Keyed by the node, so a different node in the same place is a different view (mount/unmount);
    /// overrides are not part of the key.
    public var body: some View { NodeHost(node: node, overrides: overrides).id(node.id) }
}

/// A control's press (react-lang `triggerAction` bound to one control).
@MainActor
public struct OpenUIPress {
    /// The visible label (a button's label, a list row's title).
    public let label: String
    let run: @MainActor () -> Void

    /// A press that runs `action`: for previews and tests of views that take a press (the
    /// renderer's presses come from `OpenUIComponentContext.press`).
    public init(label: String, action: @escaping @MainActor () -> Void) {
        self.label = label
        run = action
    }

    public func callAsFunction() { run() }
}

/// A form field's value, validation state and edit handlers (react-lang useStateField +
/// useFormValidation, as react-ui Input uses them).
@MainActor
public struct OpenUIFieldContext {
    public let name: String
    /// `rules.required` is true.
    public let isRequired: Bool
    /// The validation message to show, nil when valid.
    public let error: String?
    /// The text shown now.
    public let currentText: String
    /// The raw value (the bound variable, or the field's `{value}`).
    public let value: Binding<OpenUIValue>
    /// The value as text: each set is one user edit.
    public let text: Binding<String>
    /// The label of the enclosing FormControl (for the control's accessibility label); nil when
    /// the field is not inside one.
    public let label: String?
    let focus: @MainActor (Bool) -> Void
    let writeDefault: @MainActor (OpenUIValue) -> Void
    let check: @MainActor (OpenUIValue) -> String?
    let writeIn: @MainActor (OpenUIValue, String?) -> Void
    let readIn: @MainActor (String?) -> OpenUIValue?

    /// Call when the control gains or loses focus (focus clears the error, blur validates).
    public func focusChanged(_ focused: Bool) { focus(focused) }

    /// react-lang `validateField(name, value, rules)`: runs the field's rules on a raw value (a
    /// record of checkboxes, an array, a range) and shows the result as the field's error. Rules
    /// as lang-core: `required` on a record needs at least one `true`, on an array an item;
    /// `min`/`max` on a range read its first value. Returns the message (nil when valid). The
    /// error is shown only inside a form (outside one there is nothing to show it).
    @discardableResult
    public func validate(_ value: OpenUIValue) -> String? { check(value) }

    /// One user edit, stored under the field's name in form `formName` instead of the enclosing
    /// form (react-ui EditableTable `setFieldValue(tableName, ..., tableName, rows)`); nil uses
    /// the enclosing form. A field bound to a `$variable` writes the variable. Ignored while
    /// streaming.
    public func write(_ value: OpenUIValue, formName: String? = nil) { writeIn(value, formName) }

    /// The value stored under the field's name in form `formName` (nil: the enclosing form),
    /// unwrapped from `{value}`; nil when nothing is stored (react-lang `getFieldValue`). The
    /// calling view depends on it.
    public func stored(formName: String? = nil) -> OpenUIValue? { readIn(formName) }

    /// react-lang `useSetDefaultValue`: stores the component's default as the field's value, not as
    /// a user edit. It writes only after the stream has ended and only while nothing is stored under
    /// the field's name (untouched, or cleared to null); it sends no `onStateUpdate` and leaves
    /// validation alone. A field bound to a `$variable` and a null default write nothing. Call it
    /// from the view after a render, as React's effect runs: for example
    /// `.task(id: key) { field.setDefault(value) }` with a key of what the call depends on
    /// (`ctx.isStreaming`, the default, `field.value.wrappedValue`).
    public func setDefault(_ value: OpenUIValue) { writeDefault(value) }
}

/// What one view's closure registered while it ran (only collected when an observer is attached).
@MainActor
final class RenderCollector {
    var presses: [OpenUIPress] = []
    var field: OpenUIFieldContext?
}

extension OpenUIComponentContext {
    /// The message's resource limits (a component that expands data, such as a chart's cells,
    /// keeps within `limits.nodes`).
    public var limits: OpenUILimits { session.limits }

    /// This component instance's identity (layout instrumentation, `ForEach` ids).
    public var nodeID: OpenUINodeID { OpenUINodeID(raw: node.id) }

    /// Components under this node's parts that are not parts themselves (a Button the parser let
    /// into a chart's series): views React never renders. A component that draws its parts itself
    /// (a chart) mounts these out of sight, so the view layer has every component the tree has.
    /// Reading the parts makes this view depend on them.
    public func strayViews() -> [OpenUIChild] {
        var out: [OpenUIChild] = []
        var stack: [(Node, Int)] = [(node, 0)]
        while let (n, depth) = stack.popLast() {
            guard depth < OpenUILimits.nestingLimit else { continue }
            for case .slot(let items) in n.content.props {
                for case .child(let c) in items.joined() {
                    if c.kind == .part { stack.append((c, depth + 1)) } else { out.append(OpenUIChild(node: c, session: session)) }
                }
            }
        }
        return out
    }
}
