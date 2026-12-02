// Two-way values and form fields of typed components (react-lang `reactive()` props, `useStateField`
// and `useFormValidation` as react-ui Input uses them). `@OpenUIBinding var value: T` is a prop the
// model may bind to a `$variable` or give a literal; `OpenUIFormField(name, value: $value, rules:)`
// makes it a form field: lang-core `resolveStateField` picks the value, the enclosing form validates
// it on submit while the field is on screen.
import SwiftUI

/// A two-way prop (`$binding<T>` in the prompt): the model passes a `$variable` (read and written
/// two-way) or a literal (the first value). Optional for the model when the type is optional or
/// the property has an initial value, as every prop.
///
/// ```swift
/// @OpenUIComponent
/// struct PassengerCount: View {
///     @OpenUIBinding var count: Int                // count: $binding<number>
///     var body: some View { Stepper("\(count)", value: $count.binding) }
/// }
/// ```
///
/// - `count` reads and writes the value; `$count.binding` is a SwiftUI `Binding` for controls;
///   `$count` is what `OpenUIFormField(name, value: $count)` takes.
/// - Bound to a `$variable`: that variable. Otherwise the value the user set, kept in the message
///   state under the prop's name (in the enclosing form's entry, or at page level), else the
///   model's literal, else the initial value (or the type's empty value: "", 0, false, nil, []).
/// - Writes are user changes (`onStateUpdate`); ignored while the message streams.
/// - Outside a message (a `#Preview`) it keeps local state.
@propertyWrapper
public struct OpenUIBinding<Value: OpenUIBindable>: DynamicProperty {
    @State private var local: Value
    let element: OpenUIBindingElement<Value>?

    /// A binding with local state (previews; the memberwise initializer).
    public init(wrappedValue: Value) {
        _local = State(initialValue: wrappedValue)
        element = nil
    }

    init(element: OpenUIBindingElement<Value>) {
        _local = State(initialValue: element.declared ?? Value.openUIEmpty)
        self.element = element
    }

    @MainActor public var wrappedValue: Value {
        get { element.map { $0.read(key: nil, scope: $0.node.drawnFormScope, tracked: true) } ?? local }
        nonmutating set {
            guard let element else { local = newValue; return }
            element.write(newValue, key: nil, scope: element.node.drawnFormScope)
        }
    }

    /// The binding itself: pass it to `OpenUIFormField(name, value: $value)`.
    public var projectedValue: OpenUIBinding<Value> { self }

    /// The value as a SwiftUI `Binding` (`Stepper(value: $count.binding)`).
    @MainActor public var binding: Binding<Value> {
        Binding(get: { wrappedValue }, set: { wrappedValue = $0 })
    }
}

/// The element and prop an `OpenUIBinding` belongs to (set by `@OpenUIComponent`).
struct OpenUIBindingElement<Value: OpenUIBindable> {
    let context: OpenUIComponentContext
    let prop: String
    /// The property's initial value (nil: none was written).
    let declared: Value?

    /// The value the Swift getter shows when nothing else gives one: the initial value, else
    /// `Value.openUIEmpty`. Validation never sees it (`raw`).
    var fallback: Value { declared ?? Value.openUIEmpty }

    @MainActor var node: Node { context.node }
    @MainActor var session: OpenUISession { context.session }

    /// lang-core `resolveStateField`: the bound variable; else the value stored under `key` (the
    /// field's name; nil: the prop's name) in `scope`'s entry (nil: at page level); else the
    /// literal; else the fallback. A value of another type reads as the next source.
    @MainActor func read(key: String?, scope: FormScope?, tracked: Bool) -> Value {
        _ = node.content
        let written = node.data(prop)
        if case .binding(let b)? = written?.kind {
            let current = tracked ? session.values.read(b.target) : session.values.get(b.target)
            return current.flatMap { Value(openUIValue: $0) } ?? fallback
        }
        let name = key ?? prop
        if !name.isEmpty, let stored = session.storedValue(name: name, form: session.formName(scope), tracked: tracked),
           let value = Value(openUIValue: stored) {
            return value
        }
        if let written, !written.isNull, let value = Value(openUIValue: written) { return value }
        return fallback
    }

    /// The value as react-lang's `field.value` holds it, for validation: the bound variable's value;
    /// else the value stored under `key` (of any type); else the literal; else the initial value;
    /// else null. An untouched `Int` field with `{required: true}` is therefore empty, not 0.
    @MainActor func raw(key: String?, scope: FormScope?) -> OpenUIValue {
        let written = node.data(prop)
        if case .binding(let b)? = written?.kind { return session.values.get(b.target) ?? .null }
        let name = key ?? prop
        if !name.isEmpty, let stored = session.storedValue(name: name, form: session.formName(scope), tracked: false) {
            return stored
        }
        if let written, !written.isNull { return written }
        return declared?.openUIValue ?? .null
    }

    /// react-ui `useHydrateDefaultFieldValue`: the initial value is stored under `key` when the
    /// model gave no other literal and no `$variable`, so an untouched field submits it. (The
    /// element carries the spec default for an absent prop, so a prop equal to it counts as absent.)
    @MainActor func writeDefault(key: String, scope: FormScope?) {
        guard let declared else { return }
        let value = declared.openUIValue
        if let written = node.data(prop), !written.isNull, written != value { return }
        session.writeFieldDefault(node, name: key, scope: scope, value)
    }

    /// One user change: the bound variable, else the value stored under `key` (nil: the prop's name)
    /// in `scope`'s entry.
    @MainActor func write(_ value: Value, key: String?, scope: FormScope?) {
        session.writeOpenUIBinding(node, prop: prop, key: key ?? prop, scope: scope, value.openUIValue)
    }
}

extension OpenUIComponentContext {
    /// The `OpenUIBinding` of a two-way prop (what `@OpenUIComponent` writes for an
    /// `@OpenUIBinding var`). `default`: the property's initial value.
    @_documentation(visibility: internal)
    public func _openUIBinding<T: OpenUIBindable>(_ type: T.Type, _ prop: String, default value: T? = nil) -> OpenUIBinding<T> {
        OpenUIBinding(element: OpenUIBindingElement(context: self, prop: prop, declared: value))
    }
}

/// A form field of a typed component (react-lang `useStateField(name, value)` with
/// `useFormValidation`, as react-ui Input uses them). It gives `content` the field: its value,
/// validation message, whether it is enabled, and the focus handler.
///
/// ```swift
/// /// Pick a seat.
/// @OpenUIComponent
/// struct SeatPicker: View {
///     var name: String
///     var seats: [String]
///     var rules: OpenUIRules?
///     @OpenUIBinding var value: String?
///     var body: some View {
///         OpenUIFormField(name, value: $value, rules: rules) { field in
///             Picker("Seat", selection: field.$value) { ... }.disabled(!field.enabled)
///             Text(field.value ?? "–")
///         }
///     }
/// }
/// ```
///
/// - Read and write the value only through `field` (`field.value`, `field.$value`). The
///   `@OpenUIBinding` property is the raw input, as react's `props.value` next to
///   `useStateField(props.name, props.value)`: inside a form it is not the field's value.
/// - The value (lang-core `resolveStateField`): the `$variable` when the model bound one; else the
///   value stored under `name` in the enclosing form's entry (outside a form: in the message
///   state, saved and restored with it); else the model's literal; else the initial value.
/// - While the field is on screen and the message is not streaming, it registers its rules with
///   the enclosing form, which validates it on submit. A field that is not shown is not validated.
/// - `focusChanged(true)` clears the error, `focusChanged(false)` validates the value; a change
///   clears the error.
/// - Several fields in one component: one `OpenUIFormField` per name and value prop.
/// - Outside a message (a `#Preview`) the value is local and there is no error.
public struct OpenUIFormField<Value: OpenUIBindable, Content: View>: View {
    private let name: String
    private let value: OpenUIBinding<Value>
    private let rules: OpenUIRules?
    private let content: (OpenUIField<Value>) -> Content
    @State private var registration = FieldRegistration()
    @Environment(\.isEnabled) private var isEnabled
    /// The form the field is drawn in (the nearest `OpenUIForm` or library Form around it).
    @Environment(\.openUIFormScope) private var form

    public init(_ name: String, value: OpenUIBinding<Value>, rules: OpenUIRules? = nil,
                @ViewBuilder content: @escaping (OpenUIField<Value>) -> Content) {
        self.name = name; self.value = value; self.rules = rules; self.content = content
    }

    public var body: some View {
        let rules = self.rules?.openUIValue ?? .null
        if let element = value.element {
            let session = element.session, node = element.node, name = self.name, form = self.form
            let streaming = session.isStreaming
            let field = OpenUIField(
                value: Binding(get: { element.read(key: name, scope: form, tracked: true) },
                               set: { newValue in
                                   element.write(newValue, key: name, scope: form)
                                   if langHasRules(rules) { session.clearFieldError(node, name: name, scope: form) }
                               }),
                error: session.forms.error(scope: form, field: name),
                enabled: isEnabled && !streaming,
                focus: { focused in
                    session.fieldFocusChanged(node, name: name, scope: form, rules: rules, focused: focused,
                                              value: element.raw(key: name, scope: form))
                })
            let key = FieldRegistration.Key(name: name, rules: rules, streaming: streaming, form: form.map(ObjectIdentifier.init))
            content(field)
                .onAppear {
                    if !streaming { element.writeDefault(key: name, scope: form) }
                    registration.update(key, session: session, node: node, scope: form) { element.raw(key: name, scope: form) }
                }
                .onChange(of: key) { _, next in
                    if !next.streaming { element.writeDefault(key: next.name, scope: form) }
                    registration.update(next, session: session, node: node, scope: form) { element.raw(key: next.name, scope: form) }
                }
                .onDisappear { registration.remove() }
        } else {
            content(OpenUIField(value: value.binding, error: nil, enabled: isEnabled, focus: { _ in }))
        }
    }
}

/// A form field as `OpenUIFormField` gives it to its content.
@MainActor
public struct OpenUIField<Value> {
    /// The value; setting it is one user change (stored under the field's name, or in the bound
    /// `$variable`; ignored while the message streams). `field.$value` is a SwiftUI `Binding` for
    /// controls (`TextField("Seat", text: field.$value)`).
    @Binding public var value: Value
    /// The validation message to show, nil when valid (or outside a form).
    public let error: String?
    /// False while the message streams (and when the view is disabled): disable the control.
    public let enabled: Bool
    private let focus: @MainActor (Bool) -> Void

    init(value: Binding<Value>, error: String?, enabled: Bool, focus: @escaping @MainActor (Bool) -> Void) {
        _value = value; self.error = error; self.enabled = enabled; self.focus = focus
    }

    /// Call when the control gains or loses focus: focus clears the error, leaving validates the
    /// value (react-ui Input `onFocus` / `onBlur`).
    public func focusChanged(_ focused: Bool) { focus(focused) }
}

/// One `OpenUIFormField`'s registration with its form (react-lang `registerField` /
/// `unregisterField`), kept while the field is on screen.
@MainActor
final class FieldRegistration {
    struct Key: Equatable {
        let name: String
        let rules: OpenUIValue
        let streaming: Bool
        /// The form it is drawn in.
        let form: ObjectIdentifier?
    }

    private static var nextID = 0
    private let id: Int
    private weak var forms: Forms?

    init() {
        Self.nextID += 1
        id = Self.nextID
    }

    /// Registers the field with `scope` (the form it is drawn in) when it has rules and the
    /// message is not streaming; unregisters it otherwise.
    func update(_ key: Key, session: OpenUISession, node: Node, scope: FormScope?, value: @escaping @MainActor () -> OpenUIValue) {
        remove()
        guard !key.streaming, !key.name.isEmpty, langHasRules(key.rules), let scope, !node.detached else { return }
        session.forms.register(id, scope: scope, name: key.name, rules: key.rules, value: value)
        forms = session.forms
    }

    func remove() {
        forms?.unregister(id)
        forms = nil
    }
}
