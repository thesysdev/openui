// react-lang hooks/useFormValidation.ts `useCreateFormValidation` (one per form scope) and the
// field half of react-ui Input (register, focus, change, blur): a field (`OpenUIFormField`) registers
// its name, rules and a value reader with its form while it is on screen, as react-lang
// `registerField(name, rules, getValue)`.

/// One `OpenUIForm` (react-lang FormNameContext + `useCreateFormValidation`). Views find it in the
/// `openUIFormScope` environment value; the nearest one wins, as in react.
@MainActor
final class FormScope {
    private static var nextID = 0
    let id: Int
    /// The form's name (as last drawn).
    var name: String = ""
    /// The `OpenUIForm` left the screen.
    var removed = false
    /// The session's `edits` when the form last drew: a new name seen after an edit is a rename.
    var edits = 0

    init(name: String) {
        Self.nextID += 1
        id = Self.nextID; self.name = name
    }

    /// The form's name; nil when empty.
    var currentName: String? { name.isEmpty ? nil : name }
}

@MainActor
final class Forms {
    /// Fields by registration id (creation order).
    private var fields: [Int: FieldRegistrationEntry] = [:]
    /// Validation messages by form scope id, then field name.
    private var errors: [Int: [String: String]] = [:]
    private var cells: [Int: [String: VersionCell]] = [:]

    // MARK: Fields (OpenUIFormField)

    /// react-lang `registerField(name, rules, getValue)` for the form scope `scope`.
    func register(_ id: Int, scope: FormScope, name: String, rules: OpenUIValue, value: @escaping @MainActor () -> OpenUIValue) {
        fields[id] = FieldRegistrationEntry(scope: scope, name: name, rules: rules, value: value)
    }

    /// react-lang `unregisterField`.
    func unregister(_ id: Int) { fields[id] = nil }

    /// Fields registered with `scope`, in registration order (a later one with the same name
    /// wins, as in react-lang's map).
    func fields(in scope: FormScope) -> [FieldRegistrationEntry] {
        fields.keys.sorted().compactMap { fields[$0] }.filter { $0.scope === scope && !$0.scope.removed }
    }

    // MARK: Errors

    /// The field's message; the calling view depends on it.
    func error(scope: FormScope?, field: String?) -> String? {
        guard let scope, let field else { return nil }
        _ = cell(scope.id, field).version
        return errors[scope.id]?[field]
    }

    func set(scope: FormScope, field: String, _ message: String?) {
        var next = errors[scope.id] ?? [:]
        next[field] = message
        replace(scope.id, with: next)
    }

    /// `validateForm`: replaces the scope's messages.
    func replace(scope: FormScope, with next: [String: String]) {
        replace(scope.id, with: next)
    }

    /// Stores the messages of scope `id` and bumps the cells of the fields whose message changed.
    private func replace(_ id: Int, with next: [String: String]) {
        let old = errors[id] ?? [:]
        guard old != next else { return }
        errors[id] = next
        for name in Set(old.keys).union(next.keys) where old[name] != next[name] { cells[id]?[name]?.version += 1 }
    }

    /// An `OpenUIForm` left the screen: its messages go (its fields unregister themselves).
    func drop(_ scope: FormScope) {
        replace(scope: scope, with: [:])
    }

    /// Drops every message (a replaced message starts clean).
    func clearAll() {
        for id in errors.keys { replace(id, with: [:]) }
    }

    private func cell(_ scope: Int, _ field: String) -> VersionCell {
        if let c = cells[scope]?[field] { return c }
        let c = VersionCell()
        cells[scope, default: [:]][field] = c
        return c
    }
}

/// A field's registration: its form scope, name, rules and how to read its value now.
@MainActor
struct FieldRegistrationEntry {
    let scope: FormScope
    let name: String
    let rules: OpenUIValue
    let value: @MainActor () -> OpenUIValue
}
