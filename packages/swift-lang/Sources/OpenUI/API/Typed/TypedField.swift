// Two-way props and form fields (react-lang `reactive()`, `useStateField`, `useFormValidation`).
import SwiftUI

/// A two-way prop (`$binding<T>`): a `$variable` read and written, or a literal first value.
/// `$x.binding` is a SwiftUI `Binding`; `$x` goes to `OpenUIFormField`. Writes are user changes.
@propertyWrapper
public struct OpenUIBinding<Value: OpenUIBindable>: DynamicProperty {
    @State private var local: Value
    private let initial: Value
    let element: OpenUIBindingElement<Value>?

    /// A binding with local state (previews; the memberwise initializer).
    public init(wrappedValue: Value) {
        _local = State(initialValue: wrappedValue)
        initial = wrappedValue
        element = nil
    }

    init(element: OpenUIBindingElement<Value>) {
        initial = element.declared ?? Value.openUIEmpty
        _local = State(initialValue: initial)
        self.element = element
    }

    @MainActor public var wrappedValue: Value {
        get { element.map { $0.read(key: nil, scope: $0.node.drawnFormScope, tracked: true) } ?? local }
        nonmutating set {
            guard let element else { local = newValue; return }
            element.write(newValue, key: nil, scope: element.node.drawnFormScope)
        }
    }

    /// Sets the value to null, as react-lang's `setValue(null)` (`$count.clear()`): the `$variable` (or,
    /// for a literal, the value stored under the prop's name) holds null, which `onStateUpdate` reports
    /// and a `required` rule fails; a literal binding then reads its literal again. Local state (a
    /// preview) goes back to its initial value.
    @MainActor public func clear() {
        guard let element else { local = initial; return }
        element.session.writeOpenUIBinding(element.node, prop: element.prop, key: element.prop, scope: element.node.drawnFormScope, .null)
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
    /// literal; else the fallback. A value of another type reads as the next source (a `String`
    /// shows a number or boolean as its text, as react-ui Input).
    @MainActor func read(key: String?, scope: FormScope?, tracked: Bool) -> Value {
        _ = node.content
        let written = node.written(prop)
        if case .binding(let b)? = written?.kind {
            let current = tracked ? session.values.read(b.target) : session.values.get(b.target)
            return current.flatMap { Value._openUIMakeShown($0) } ?? fallback
        }
        let name = key ?? prop
        if !name.isEmpty, let stored = session.storedValue(name: name, form: session.formName(scope), tracked: tracked),
           let value = Value._openUIMakeShown(stored) {
            return value
        }
        if let written, !written.isNull, let value = Value._openUIMakeShown(written) { return value }
        return fallback
    }

    /// The value as react-lang's `field.value` holds it, for validation: the bound variable's value;
    /// else the value stored under `key` (of any type); else the literal; else the initial value;
    /// else null. An untouched `Int` field with `{required: true}` is therefore empty, not 0.
    @MainActor func raw(key: String?, scope: FormScope?) -> OpenUIValue {
        let written = node.written(prop)
        if case .binding(let b)? = written?.kind { return session.values.get(b.target) ?? .null }
        let name = key ?? prop
        if !name.isEmpty, let stored = session.storedValue(name: name, form: session.formName(scope), tracked: false) {
            return stored
        }
        if let written, !written.isNull { return written }
        return declared?.openUIValue ?? .null
    }

    /// react-ui `useHydrateDefaultFieldValue`: the value the field shows first is stored under `key`
    /// when no `$variable` is bound, so an untouched field submits it: the model's literal (react-ui
    /// Input does not store it; here the value a field shows is the value it submits), else the initial value.
    @MainActor func writeDefault(key: String, scope: FormScope?) {
        let written = node.written(prop)
        if case .binding? = written?.kind { return }
        let value: OpenUIValue
        if let written, !written.isNull, Value._openUIMake(written) != nil {
            value = written
        } else if let declared {
            value = declared.openUIValue
        } else {
            return
        }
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

/// A form field (react-lang `useStateField(name, value)` + `useFormValidation`). Read the value
/// only through `field`: the bound `$variable`, else the value stored under `name` in the form's
/// entry (or page state), else the literal. Registers its rules with the form while its view is alive.
///
/// Without `value` (react-lang `useStateField(name)`, as react-ui Chips and OptionCards use it) the
/// value is only what is stored under `name`. `default` is react-ui `useHydrateDefaultFieldValue`:
/// once the message is done it is stored under `name` while nothing is stored there (also again
/// after the value is cleared), so an untouched field submits it; with `value` it replaces the
/// property's initial value.
public struct OpenUIFormField<Value: OpenUIBindable, Content: View>: View {
    private let name: String
    private let value: OpenUIBinding<Value>?
    private let rules: OpenUIRules?
    private let initial: Value?
    private let content: (OpenUIField<Value>) -> Content
    /// The value of a field with no value prop outside a message (a `#Preview`).
    private let local: OpenUIBinding<Value>
    @State private var registration = FieldRegistration()
    @Environment(\.isEnabled) private var isEnabled
    /// The form the field is drawn in (the nearest `OpenUIForm` or library Form around it).
    @Environment(\.openUIFormScope) private var form
    /// The component the field is drawn in (a field with no value prop reads its element from it).
    @Environment(\.openUITrigger) private var trigger

    public init(_ name: String, value: OpenUIBinding<Value>? = nil, rules: OpenUIRules? = nil, default: Value? = nil,
                @ViewBuilder content: @escaping (OpenUIField<Value>) -> Content) {
        self.name = name; self.value = value; self.rules = rules; initial = `default`; self.content = content
        local = value ?? OpenUIBinding(wrappedValue: `default` ?? Value.openUIEmpty)
    }

    /// The element the value is read from and written to; nil outside a message.
    private var element: OpenUIBindingElement<Value>? {
        if let value {
            guard let element = value.element else { return nil }
            guard let initial else { return element }
            return OpenUIBindingElement(context: element.context, prop: element.prop, declared: initial)
        }
        // No value prop: "" reads nothing the model wrote, only what is stored under the name.
        return trigger.owner.map {
            OpenUIBindingElement(context: OpenUIComponentContext(node: $0.node, session: $0.session, collector: nil),
                                 prop: "", declared: initial)
        }
    }

    public var body: some View {
        let rules = self.rules?.openUIValue ?? .null
        if let element {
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
                request: { value in
                    guard let address = session.address(of: node) else { return nil }
                    let shown = element.read(key: name, scope: form, tracked: true)
                    return OpenUIPressRequest(address: address, kind: .write(
                        prop: element.prop, key: name, formName: form?.currentName,
                        value: value.openUIValue.jsonString, shown: shown.openUIValue.jsonString))
                },
                focus: { focused in
                    session.fieldFocusChanged(node, name: name, scope: form, rules: rules, focused: focused,
                                              value: element.raw(key: name, scope: form))
                })
            let key = FieldRegistration.Key(name: name, rules: rules, streaming: streaming, form: form.map(ObjectIdentifier.init))
            // Stores the initial value once the message settled and registers the field with its form.
            let sync = { (key: FieldRegistration.Key) in
                if !key.streaming { element.writeDefault(key: key.name, scope: form) }
                registration.update(key, session: session, node: node, scope: form) { element.raw(key: key.name, scope: form) }
            }
            if session.isActive {
                content(field)
                    .onAppear { sync(key) }
                    .onChange(of: key) { _, next in sync(next) }
                    // react-ui `useHydrateDefaultFieldValue` runs again when the value is cleared: the
                    // initial value is stored again.
                    .onChange(of: session.storedValue(name: name, form: session.formName(form), tracked: true) == nil) { _, cleared in
                        if cleared, !session.isStreaming { element.writeDefault(key: name, scope: form) }
                    }
            } else {
                content(field)
            }
        } else {
            content(OpenUIField(value: local.binding, error: nil, enabled: isEnabled, focus: { _ in }))
        }
    }
}

/// A form field as `OpenUIFormField` gives it to its content.
@MainActor
public struct OpenUIField<Value> {
    /// The value; setting it is one user change (stored under the field's name, or in the bound
    /// `$variable`; it lands while the message streams, as in react-lang). `field.$value` is a SwiftUI `Binding` for
    /// controls (`TextField("Seat", text: field.$value)`).
    @Binding public var value: Value
    /// The validation message to show, nil when valid (or outside a form).
    public let error: String?
    /// False while the message streams (and when the view is disabled): disable the control.
    public let enabled: Bool
    private let focus: @MainActor (Bool) -> Void

    private let request: @MainActor (Value) -> OpenUIPressRequest?

    init(value: Binding<Value>, error: String?, enabled: Bool,
         request: @escaping @MainActor (Value) -> OpenUIPressRequest? = { _ in nil },
         focus: @escaping @MainActor (Bool) -> Void) {
        self.request = request
        _value = value; self.error = error; self.enabled = enabled; self.focus = focus
    }

    /// A choice control can deliver a field edit to a host in another process.
    public func press(setting value: Value) -> OpenUIPress {
        guard enabled else { return .none }
        return OpenUIPress(label: "", request: { request(value) }) { self.value = value }
    }

    /// Call when the control gains or loses focus: focus clears the error, leaving validates the
    /// value (react-ui Input `onFocus` / `onBlur`).
    public func focusChanged(_ focused: Bool) { focus(focused) }

    /// Validates the value now (react-lang `validateField`, which react-ui's choice controls call
    /// after each pick, where a text field validates on blur): shows the error, or clears it when the
    /// value passes. Nothing outside a form or without rules.
    public func validate() { focus(false) }
}

/// One `OpenUIFormField`'s registration with its form (react-lang `registerField` /
/// `unregisterField`), kept while the field's view is alive (react: while it is mounted): also off
/// screen in a lazy list or another tab, where SwiftUI keeps the view's state. It goes with that
/// state (`deinit`), not on `onDisappear`.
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

    isolated deinit { remove() }
}
