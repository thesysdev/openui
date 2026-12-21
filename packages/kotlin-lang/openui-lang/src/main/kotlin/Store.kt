package com.openui.lang

/**
 * lang-core runtime/store.ts: createStore, headless (subscription is the renderer's). One owner;
 * [snapshot] is an immutable object safe to hand to an [EvaluationContext].
 */
@OpenUIInternalApi
public class Store {
    private val state = LinkedHashMap<String, OpenUIValue>()
    private val pristine = HashSet<String>()
    private var snap: OpenUIObject = OpenUIObject.Empty

    public fun get(name: String): OpenUIValue? = state[name]

    /** lang-core store.ts: getSnapshot. */
    public val snapshot: OpenUIObject get() = snap

    private fun rebuild() {
        val b = ObjectBuilder(state.size)
        for ((k, v) in state) b.set(k, v)
        snap = b.build(false)
    }

    private fun absent(v: OpenUIValue?): OpenUIValue = v ?: OpenUIValue.UNDEFINED

    /**
     * lang-core store.ts: set. `pristine` restores a declared default that a later parse may still
     * replace. Returns true when the state changed (the renderer notifies its listeners).
     */
    public fun set(name: String, value: OpenUIValue, pristine: Boolean = false): Boolean {
        if (pristine) this.pristine.add(name) else this.pristine.remove(name)
        val existing = absent(state[name])
        if (JsCoercion.sameValue(existing, value)) return false
        if (value is OpenUIObject && existing is OpenUIObject && value.size == existing.size &&
            value.keyArray.indices.all { JsCoercion.sameValue(value.valueArray[it], absent(existing[value.keyArray[it]])) }) return false
        state[name] = value
        rebuild()
        return true
    }

    /**
     * lang-core store.ts: initialize. Defaults replace a pristine value; user-set and persisted values
     * are never overwritten, and keys are never deleted. Returns true when the state changed.
     */
    public fun initialize(defaults: OpenUIObject, persisted: OpenUIObject): Boolean {
        var changed = false
        for (i in persisted.keyArray.indices) {
            val key = persisted.keyArray[i]
            val v = persisted.valueArray[i]
            pristine.remove(key)
            if (!state.containsKey(key) || !JsCoercion.sameValue(state[key]!!, v)) { state[key] = v; changed = true }
        }
        for (i in defaults.keyArray.indices) {
            val key = defaults.keyArray[i]
            val v = defaults.valueArray[i]
            if (!state.containsKey(key)) { state[key] = v; pristine.add(key); changed = true }
            else if (pristine.contains(key) && !JsCoercion.sameValue(state[key]!!, v)) { state[key] = v; changed = true }
        }
        if (changed) rebuild()
        return changed
    }
}
