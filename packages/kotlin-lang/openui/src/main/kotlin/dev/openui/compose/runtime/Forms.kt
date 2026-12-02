package dev.openui.compose.runtime

import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.mutableIntStateOf
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIValue
import dev.openui.compose.validateFieldRules

/**
 * Named field values (react-lang useStateField; CONTRACT section 6): an unbound field keeps
 * `{value: text}` under its name, inside its form's entry (`store[form][name]`) or at page level
 * (`store[name]`).
 */
internal object Fields {
    /**
     * react-lang getFieldValue(formName, name): the value stored under [name] in form [form] (or at
     * page level when [form] is null or empty), unwrapped from `{value}`; null when nothing is stored.
     */
    fun readNamed(store: StateStore, form: String?, name: String, reads: ReadSet?): OpenUIValue? {
        val f = form?.takeIf { it.isNotEmpty() }
        val stored = if (f == null) store.read(name, reads) else {
            store.readField(f, name, reads)
            (store.get(f) as? OpenUIObject)?.get(name)
        }
        return (stored as? OpenUIObject)?.get("value") ?: stored
    }

    /** [readNamed], or [orElse] when nothing (or null) is stored. */
    fun readNamed(store: StateStore, form: String?, name: String, reads: ReadSet?, orElse: OpenUIValue): OpenUIValue {
        val v = readNamed(store, form, name, reads)
        return if (v == null || v.isNull) orElse else v
    }
}

/**
 * The runtime form-field index and validation (react-lang useFormValidation; react-ui Input). A
 * field registers while it is composed (`rememberOpenUIField`); validation reads each registered
 * field's name, rules and value at that moment. One error cell per
 * (form, field), so validating reruns only the views that show an error.
 */
internal class Forms {
    /**
     * A field registered by `rememberOpenUIField` (react-lang registerField): its form [scope], [name],
     * [rules] and how to read its raw [value] at validation time. Identity, not equality.
     */
    class Registration(val scope: FormKey, val name: String, val rules: OpenUIValue, val value: () -> OpenUIValue)

    private val registered = LinkedHashSet<Registration>()
    private val errors = HashMap<FormKey, HashMap<String, String>>()
    private val cells = HashMap<FormKey, HashMap<String, MutableIntState>>()

    fun register(r: Registration) { registered.add(r) }

    fun unregister(r: Registration) { registered.remove(r) }

    private fun cell(scope: FormKey, name: String): MutableIntState = cells.getOrPut(scope) { HashMap() }.getOrPut(name) { mutableIntStateOf(0) }

    /** The error shown for field [name] of form [scope], recording the read. Outside a form there is none. */
    fun error(scope: FormKey?, name: String, reads: ReadSet?): String? {
        if (scope == null) return null
        val c = cell(scope, name)
        reads?.add(c)
        c.intValue
        return errors[scope]?.get(name)
    }

    private fun set(scope: FormKey, name: String, message: String?) {
        val map = errors.getOrPut(scope) { HashMap() }
        if (map[name] == message) return
        if (message == null) map.remove(name) else map[name] = message
        cell(scope, name).intValue++
    }

    fun clear(scope: FormKey?, name: String) {
        if (scope != null && errors[scope]?.containsKey(name) == true) set(scope, name, null)
    }

    /** Validates every registered field of [scope] with its raw value; true when all pass. */
    fun validate(scope: FormKey): Boolean {
        val next = LinkedHashMap<String, String?>()
        for (r in registered) {
            if (r.scope !== scope) continue
            next[r.name] = validateFieldRules(r.value(), r.rules)
        }
        val old = errors[scope]?.keys?.toList() ?: emptyList()
        for (name in old) if (next[name] == null) set(scope, name, null)
        for ((name, message) in next) set(scope, name, message)
        return next.values.all { it == null }
    }

    /** One registered field [name] with [value] and [rules] (a typed field's change or blur); the error, or null. */
    fun validateRules(scope: FormKey, name: String, value: OpenUIValue, rules: OpenUIValue): String? {
        val message = validateFieldRules(value, rules)
        set(scope, name, message)
        return message
    }

    /** A replaced message starts without validation errors; old forms are not kept. */
    fun clearAll() {
        for ((scope, map) in errors) for (name in map.keys.toList()) set(scope, name, null)
        errors.clear()
        cells.clear()
    }

    /** A form left the composition: its errors and cells go with it. */
    fun dropScope(scope: FormKey) {
        registered.removeAll { it.scope === scope }
        errors.remove(scope)
        cells.remove(scope)
    }
}
