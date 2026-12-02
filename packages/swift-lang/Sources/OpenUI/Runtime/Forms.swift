// react-lang hooks/useFormValidation.ts `useCreateFormValidation` (one per form scope) and the
// field half of react-ui Input (register, focus, change, blur), on a runtime field index: a field
// registers with its form while one of its views is on screen. Never read from recorded views.
// Builder fields (the role `.formField`) register their node; typed fields (`OpenUIFormField`)
// register their name, rules and a value reader, as react-lang `registerField(name, rules, getValue)`.

/// One form (react-lang FormNameContext + `useCreateFormValidation`): a library Form component
/// (the role `.formScope`, its name read from its name prop) or an `OpenUIForm` (its name given).
/// Views find it in the `openUIFormScope` environment value; the nearest one wins, as in react.
@MainActor
final class FormScope {
    private static var nextID = 0
    let id: Int
    /// The Form component whose scope this is; nil for an `OpenUIForm`.
    private weak var node: Node?
    private let ofNode: Bool
    /// An `OpenUIForm`'s name (as last drawn).
    var name: String = ""
    /// The `OpenUIForm` left the screen.
    var removed = false

    init(node: Node) {
        Self.nextID += 1
        id = Self.nextID; self.node = node; ofNode = true
    }

    /// The scope of one `OpenUIForm`.
    init(name: String) {
        Self.nextID += 1
        id = Self.nextID; self.name = name; ofNode = false
    }

    /// The form is gone: its Form component left the tree, or its `OpenUIForm` left the screen.
    var detached: Bool { ofNode ? (node?.detached ?? true) : removed }

    /// The form's name read now (a name that streamed in is current); nil when empty.
    var currentName: String? {
        guard ofNode else { return name.isEmpty ? nil : name }
        guard let node, case .formScope(let prop)? = node.role, let name = node.data(prop)?.displayString,
              !name.isEmpty else { return nil }
        return name
    }
}

@MainActor
final class Forms {
    /// A field node and how many of its views are on screen (the host may draw a view twice).
    private struct Registration {
        let node: Node
        var count: Int
    }

    private var fields: [Int: Registration] = [:]
    /// Typed fields by registration id (creation order).
    private var typed: [Int: TypedRegistration] = [:]
    /// Validation messages by form scope id, then field name.
    private var errors: [Int: [String: String]] = [:]
    private var cells: [Int: [String: VersionCell]] = [:]

    // MARK: Registration (NodeHost appear / disappear)

    func appeared(_ node: Node) {
        fields[node.id, default: Registration(node: node, count: 0)].count += 1
    }

    func disappeared(_ node: Node) {
        guard var r = fields[node.id] else { return }
        r.count -= 1
        fields[node.id] = r.count > 0 ? r : nil
    }

    /// Registered fields of `scope`, in registration order is not kept by React either; ordered by
    /// node id (creation order) so later fields with the same name win, as in React's map.
    func registered(in scope: FormScope) -> [Node] {
        fields.values.filter { $0.count > 0 && !$0.node.detached && $0.node.drawnFormScope === scope }
            .map(\.node).sorted { $0.id < $1.id }
    }

    // MARK: Typed fields (OpenUIFormField)

    /// react-lang `registerField(name, rules, getValue)` for the form scope `scope`.
    func register(_ id: Int, scope: FormScope, name: String, rules: OpenUIValue, value: @escaping @MainActor () -> OpenUIValue) {
        typed[id] = TypedRegistration(scope: scope, name: name, rules: rules, value: value)
    }

    /// react-lang `unregisterField`.
    func unregister(_ id: Int) { typed[id] = nil }

    /// Typed fields registered with `scope`, in registration order (a later one with the same name
    /// wins, as in react-lang's map).
    func typedFields(in scope: FormScope) -> [TypedRegistration] {
        typed.keys.sorted().compactMap { typed[$0] }.filter { $0.scope === scope && !$0.scope.detached }
    }

    // MARK: Errors

    /// The field's message; the calling view depends on it.
    func error(scope: FormScope?, field: String?) -> String? {
        guard let scope, let field else { return nil }
        _ = cell(scope.id, field).version
        return errors[scope.id]?[field]
    }

    func set(scope: FormScope, field: String, _ message: String?) {
        guard errors[scope.id]?[field] != message else { return }
        errors[scope.id, default: [:]][field] = message
        cells[scope.id]?[field]?.version += 1
    }

    /// `validateForm`: replaces the scope's messages.
    func replace(scope: FormScope, with next: [String: String]) {
        let old = errors[scope.id] ?? [:]
        guard old != next else { return }
        errors[scope.id] = next
        for name in Set(old.keys).union(next.keys) where old[name] != next[name] { cells[scope.id]?[name]?.version += 1 }
    }

    /// An `OpenUIForm` left the screen: its messages go (its fields unregister themselves).
    func drop(_ scope: FormScope) {
        replace(scope: scope, with: [:])
    }

    /// Drops every message (a replaced message starts clean).
    func clearAll() {
        let old = errors
        errors = [:]
        for (scope, names) in old { for name in names.keys { cells[scope]?[name]?.version += 1 } }
    }

    private func cell(_ scope: Int, _ field: String) -> VersionCell {
        if let c = cells[scope]?[field] { return c }
        let c = VersionCell()
        cells[scope, default: [:]][field] = c
        return c
    }
}

/// A typed field's registration: its form scope, name, rules and how to read its value now.
@MainActor
struct TypedRegistration {
    let scope: FormScope
    let name: String
    let rules: OpenUIValue
    let value: @MainActor () -> OpenUIValue
}
