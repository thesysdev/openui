// react-lang useOpenUIState `getFieldValue` / `setFieldValue` and `validateForm`: a value not bound
// to a `$variable` is stored as `{value}` under its name, inside its form's entry or at page level
// (as react-ui 0.18.1 writes it).

extension OpenUISession {
    /// The form's name, read now; nil outside a form.
    func formName(_ scope: FormScope?) -> String? { scope?.currentName }

    /// A form was renamed (an edit): its old entry is removed on the next main-actor turn (a view's
    /// body must not change observed state). Not a user change: no `onStateUpdate`.
    func formRenamed(from old: String) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            self.transaction {
                if self.values.remove(old) { self.refreshNeeded = true }
            }
        }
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

    /// Writes a bound prop through its binding (a component's `binding(_:)` setter).
    func writeBinding(_ binding: LangBinding, _ value: OpenUIValue) {
        guard let parsed = currentResult else { return }
        transaction {
            writeState(binding.target, parsed.setValue(binding, to: value, evaluationContext(ErrorSink())))
        }
    }

    /// A user change of one key: one onStateUpdate when the value changed (react-lang's store
    /// subscriber: once, not twice, for a form field). A restored `$variable` stops being restored:
    /// the next store initialization (an edit) keeps the user's value, as react-lang does when the
    /// app passes the reported state back as `initialState`.
    func writeState(_ key: String, _ value: OpenUIValue, pristine: Bool = false) {
        if key.hasPrefix("$"), persisted[key] != nil {
            persisted = LangObject(persisted.entries.filter { $0.key != key }.map { ($0.key, $0.value) })
        }
        guard values.set(key, value, pristine: pristine) else { return }
        refreshNeeded = true
        inputs.onStateUpdate(OpenUIState(values.snapshot))
    }

    /// react-lang `validateForm` for one form scope: every registered field with rules (its view alive), read now.
    /// True when all pass.
    func validateForm(_ scope: FormScope) -> Bool {
        var next: [String: String] = [:]
        for field in forms.fields(in: scope) {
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
