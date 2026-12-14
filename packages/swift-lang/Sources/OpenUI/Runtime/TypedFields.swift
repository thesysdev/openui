// Typed two-way props and form fields (`@OpenUIBinding`, `OpenUIFormField`): react-lang
// `useStateField`'s setter (lang-core `resolveStateField`) and react-ui Input's focus handlers. A
// value not bound to a `$variable` is stored as `{value}` under its key in the enclosing form's entry
// (or at page level), as react-ui's inputs store it.

extension OpenUISession {
    /// One user change of an `@OpenUIBinding` prop: the bound `$variable`, else the value stored
    /// under `key` in `scope`'s entry (nil: at page level). A write while the message streams lands
    /// (react-lang `useStateField` does not guard streaming; the controls are disabled meanwhile).
    /// Nothing is written for a removed element or when the value did not change. `partial` is not
    /// checked: the parser sets it on every element while the last statement is cut off, so a reply
    /// that ended mid-statement would drop every write (react-lang never checks it either).
    func writeOpenUIBinding(_ node: Node, prop: String, key: String, scope: FormScope?, _ value: OpenUIValue) {
        guard !node.detached, currentResult != nil else { return }
        if case .binding(let b)? = node.data(prop)?.kind {
            guard values.get(b.target) != value else { return }
            writeBinding(b, value)
            return
        }
        guard !key.isEmpty else { return }
        let form = formName(scope)
        guard storedValue(name: key, form: form, tracked: false) != value else { return }
        transaction {
            let (entryKey, next) = fieldEntry(name: key, form: form, value)
            writeState(entryKey, next)
        }
    }

    /// `writeFieldDefault` for a typed field (`OpenUIFormField`): `value` is stored under `name`
    /// in `scope`'s entry (or at page level) while nothing is stored there. Not a user
    /// edit: no `onStateUpdate`. Nothing while the message streams or for a removed element.
    func writeFieldDefault(_ node: Node, name: String, scope: FormScope?, _ value: OpenUIValue) {
        guard !isStreaming, !node.detached, currentResult != nil, !value.isNull, !name.isEmpty else { return }
        let form = formName(scope)
        guard storedValue(name: name, form: form, tracked: false) == nil else { return }
        transaction {
            let (key, next) = fieldEntry(name: name, form: form, value)
            if values.set(key, next) { refreshNeeded = true }
        }
    }

    /// react-ui Input `onChange` with rules: the field's error is cleared.
    func clearFieldError(_ node: Node, name: String, scope: FormScope?) {
        guard let scope, !node.detached else { return }
        forms.set(scope: scope, field: name, nil)
    }

    /// react-ui Input `onFocus` / `onBlur`: focus clears the field's error; leaving it validates
    /// `value` against `rules`. Only in a form.
    func fieldFocusChanged(_ node: Node, name: String, scope: FormScope?, rules: OpenUIValue, focused: Bool, value: OpenUIValue) {
        guard let scope, !node.detached else { return }
        if focused {
            forms.set(scope: scope, field: name, nil)
        } else if langHasRules(rules) {
            forms.set(scope: scope, field: name, langValidate(value, rules: rules))
        }
    }
}
