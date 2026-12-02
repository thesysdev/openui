// lang-core runtime/state-field.ts `resolveStateField` and react-lang useOpenUIState
// `getFieldValue` / `setFieldValue`, for nodes whose role is `.formField`: a field bound to a
// `$variable` reads and writes it; an unbound one keeps `{value}` (no componentType, as react-ui
// 0.18.1 writes) under its name, inside its form's entry or at page level.

extension OpenUISession {
    /// The field's parts as declared by its role.
    private func fieldProps(_ node: Node) -> (name: String, value: String?, rules: String?)? {
        guard case .formField(let name, let value, let rules)? = node.role else { return nil }
        return (name, value, rules)
    }

    /// The field's name (its name prop as evaluated now).
    func fieldName(_ node: Node) -> String {
        guard let p = fieldProps(node) else { return "" }
        return node.data(p.name)?.displayString ?? ""
    }

    /// The field's rules value (null when none).
    func fieldRules(_ node: Node) -> OpenUIValue {
        guard let rules = fieldProps(node)?.rules else { return .null }
        return node.data(rules) ?? .null
    }

    /// The `$variable` the field is bound to, if any.
    private func fieldBinding(_ node: Node) -> LangBinding? {
        guard let value = fieldProps(node)?.value, case .binding(let b)? = node.data(value)?.kind else { return nil }
        return b
    }

    /// The form's name, read now (a name that streamed in is current); nil outside a form.
    func formName(_ scope: FormScope?) -> String? { scope?.currentName }

    /// `field.value`: the bound variable's value, else the unwrapped form or page entry, else the
    /// literal value prop. `tracked` makes the calling view depend on it.
    func fieldValue(_ node: Node, tracked: Bool) -> OpenUIValue {
        if let b = fieldBinding(node) { return (tracked ? values.read(b.target) : values.get(b.target)) ?? .null }
        let name = fieldName(node)
        let entry: OpenUIValue?
        if let form = formName(node.drawnFormScope) {
            let formEntry = tracked ? values.read(form) : values.get(form)
            entry = formEntry?[key: name]
        } else {
            entry = tracked ? values.read(name) : values.get(name)
        }
        if let entry, !entry.isNull { return StateStore.fieldValue(entry) ?? entry }
        guard let value = fieldProps(node)?.value else { return .null }
        return node.data(value) ?? .null
    }

    /// The value stored under the field's name (its form or page entry, unwrapped), untracked;
    /// nil when nothing is stored or the stored value is null (react-lang `getFieldValue` gives
    /// undefined). The literal value prop and a bound variable are not looked at.
    private func storedFieldValue(_ node: Node) -> OpenUIValue? {
        let name = fieldName(node)
        let entry = formName(node.drawnFormScope).map { values.get($0)?[key: name] } ?? values.get(name)
        guard let entry, !entry.isNull else { return nil }
        let value = StateStore.fieldValue(entry) ?? entry
        return value.isNull ? nil : value
    }

    /// What the field shows (`value ?? ""`).
    func fieldText(_ node: Node, tracked: Bool) -> String {
        let v = fieldValue(node, tracked: tracked)
        return v.isNull ? "" : v.displayString
    }

    /// One user edit with the field's full new value: a keystroke (the text binding's setter) and a
    /// scripted input both land here. Ignored while streaming (react-ui disables the input) or when
    /// nothing changed; a field with rules clears its error (react-ui Input onChange).
    func edit(_ node: Node, _ value: OpenUIValue) {
        guard !isStreaming, !node.detached, let parsed = currentResult else { return }
        guard fieldValue(node, tracked: false) != value else { return }
        transaction {
            let name = fieldName(node)
            if let scope = node.drawnFormScope, langHasRules(fieldRules(node)) { forms.set(scope: scope, field: name, nil) }
            if let b = fieldBinding(node) {
                let next = parsed.setValue(b, to: value, evaluationContext(ErrorSink()))
                writeState(b.target, next)
            } else {
                let (key, next) = fieldEntry(node, value)
                writeState(key, next)
            }
        }
    }

    /// The store key and value that put `value` under the field's name: `{value}` at page level, or
    /// the form's entry with the field set (`{...formData, [name]: wrapped}`: an existing key keeps
    /// its place).
    private func fieldEntry(_ node: Node, _ value: OpenUIValue) -> (String, OpenUIValue) {
        fieldEntry(name: fieldName(node), form: formName(node.drawnFormScope), value)
    }

    /// react-lang `setFieldValue(formName, undefined, name, value)`'s store write.
    func fieldEntry(name: String, form: String?, _ value: OpenUIValue) -> (String, OpenUIValue) {
        let field = OpenUIValue.object(["value": value])
        guard let form else { return (name, field) }
        let existing: [(String, OpenUIValue)] = {
            if case .object(let o)? = values.get(form)?.kind { return o.entries.map { ($0.key, $0.value) } }
            return []
        }()
        let pairs = existing.contains(where: { $0.0 == name })
            ? existing.map { $0.0 == name ? (name, field) : $0 }
            : existing + [(name, field)]
        return (form, .record(pairs))
    }

    /// react-lang `useSetDefaultValue` (react-ui `useHydrateDefaultFieldValue`): writes a
    /// component's default into the field's `{value}` once the stream has ended, only while nothing
    /// is stored under the field's name (absent or null, react-lang's `existingValue === undefined`).
    /// Not a user edit: no `onStateUpdate`, no validation change. A field bound to a `$variable`
    /// (its variable has its own declared default), a null default, a removed node and a streaming
    /// message write nothing.
    func writeFieldDefault(_ node: Node, _ value: OpenUIValue) {
        guard !isStreaming, !node.detached, currentResult != nil, !value.isNull else { return }
        guard fieldBinding(node) == nil, !fieldName(node).isEmpty, storedFieldValue(node) == nil else { return }
        transaction {
            let (key, next) = fieldEntry(node, value)
            if values.set(key, next) { refreshNeeded = true }
        }
    }

    /// react-lang `getFieldValue(form, name)`: the value under `name` in `form`'s entry (nil: at
    /// page level), unwrapped; nil when nothing (or null) is stored.
    func storedValue(name: String, form: String?, tracked: Bool) -> OpenUIValue? {
        func get(_ key: String) -> OpenUIValue? { tracked ? values.read(key) : values.get(key) }
        let entry: OpenUIValue?
        if let form {
            guard let data = get(form), case .object = data.kind else { return nil }
            entry = data[key: name]
        } else {
            entry = get(name)
        }
        guard let entry, !entry.isNull else { return nil }
        let value = StateStore.fieldValue(entry) ?? entry
        return value.isNull ? nil : value
    }

    /// `OpenUIFieldContext.stored(formName:)`: the field's stored value in `form` (nil: the enclosing
    /// form), tracked.
    func storedFieldValue(_ node: Node, formName form: String?) -> OpenUIValue? {
        storedValue(name: fieldName(node), form: form ?? formName(node.drawnFormScope), tracked: true)
    }

    /// `OpenUIFieldContext.write(_:formName:)`: one user edit stored in `form` (nil: as `edit`).
    func edit(_ node: Node, _ value: OpenUIValue, formName form: String?) {
        guard let form, fieldBinding(node) == nil else { return edit(node, value) }
        guard !isStreaming, !node.detached, currentResult != nil else { return }
        let name = fieldName(node)
        guard storedValue(name: name, form: form, tracked: false) != value else { return }
        transaction {
            if let scope = node.drawnFormScope, langHasRules(fieldRules(node)) { forms.set(scope: scope, field: name, nil) }
            let (key, next) = fieldEntry(name: name, form: form, value)
            writeState(key, next)
        }
    }

    /// `OpenUIFieldContext.validate`: react-lang `validateField(name, value, rules)` on a raw value; the
    /// message is shown under the field when it is in a form.
    func validateField(_ node: Node, _ value: OpenUIValue) -> String? {
        let rules = fieldRules(node)
        guard langHasRules(rules) else { return nil }
        let message = langValidate(value, rules: rules)
        if let scope = node.drawnFormScope, !node.detached { forms.set(scope: scope, field: fieldName(node), message) }
        return message
    }

    /// `stateField(name, initial:)`'s stored value (react-lang `useStateField` without a binding).
    func stateFieldValue(_ node: Node, name: String, tracked: Bool) -> OpenUIValue? {
        storedValue(name: name, form: formName(node.drawnFormScope), tracked: tracked)
    }

    /// `stateField(name, initial:)`'s setter: `setFieldValue(formName, undefined, name, value)`, a
    /// user change (one `onStateUpdate`).
    func writeStateField(_ node: Node, name: String, _ value: OpenUIValue) {
        guard !node.detached, currentResult != nil else { return }
        transaction {
            let (key, next) = fieldEntry(name: name, form: formName(node.drawnFormScope), value)
            writeState(key, next)
        }
    }

    /// Writes a bound prop through its binding (a component's `binding(_:)` setter).
    func writeBinding(_ binding: LangBinding, _ value: OpenUIValue) {
        guard let parsed = currentResult else { return }
        transaction {
            writeState(binding.target, parsed.setValue(binding, to: value, evaluationContext(ErrorSink())))
        }
    }

    /// A user change of one key: one onStateUpdate when the value changed (react-lang's store
    /// subscriber: once, not twice, for a form field).
    func writeState(_ key: String, _ value: OpenUIValue, pristine: Bool = false) {
        guard values.set(key, value, pristine: pristine) else { return }
        refreshNeeded = true
        inputs.onStateUpdate(OpenUIState(values.snapshot))
    }

    /// Focus clears the field's error; leaving it validates the text it shows. Only in a form.
    func focusChanged(_ node: Node, focused: Bool) {
        guard let scope = node.drawnFormScope else { return }
        let name = fieldName(node)
        if focused {
            forms.set(scope: scope, field: name, nil)
        } else {
            let rules = fieldRules(node)
            guard langHasRules(rules) else { return }
            forms.set(scope: scope, field: name, langValidate(.string(fieldText(node, tracked: false)), rules: rules))
        }
    }

    /// react-lang `validateForm` for one form scope: every registered field with rules, read now.
    /// True when all pass.
    func validateForm(_ scope: FormScope) -> Bool {
        var next: [String: String] = [:]
        for field in forms.registered(in: scope) {
            let rules = fieldRules(field)
            guard langHasRules(rules) else { continue }
            let name = fieldName(field)
            next[name] = langValidate(fieldValue(field, tracked: false), rules: rules)
            if next[name] == nil { next.removeValue(forKey: name) }
        }
        // Typed fields (`OpenUIFormField`) on screen.
        for field in forms.typedFields(in: scope) {
            if let message = langValidate(field.value(), rules: field.rules) {
                next[field.name] = message
            } else {
                next.removeValue(forKey: field.name)
            }
        }
        forms.replace(scope: scope, with: next)
        return next.isEmpty
    }
}
