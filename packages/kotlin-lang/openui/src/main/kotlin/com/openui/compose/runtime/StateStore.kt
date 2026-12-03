package com.openui.compose.runtime

import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.mutableIntStateOf
import com.openui.compose.LangStore
import com.openui.compose.OpenUIObject
import com.openui.compose.OpenUIValue
import com.openui.compose.newStore
import com.openui.compose.objectValue

/**
 * The state of one message (lang-core runtime/store.ts, react-lang useOpenUIState's store). The
 * parser's [LangStore] is the only holder of values; this adds change signals for Compose: one
 * version cell per key read, and one per form field (`form` NUL `name`), so an edit reruns only
 * the views that read what changed.
 */
internal class StateStore {
    val store: LangStore = newStore()
    private val cells = HashMap<String, MutableIntState>()
    private val fieldCells = HashMap<String, HashMap<String, MutableIntState>>()
    private var unwrapped: OpenUIObject? = null
    private var unwrappedFrom: OpenUIObject? = null

    fun get(key: String): OpenUIValue? = store.get(key)

    /** [key]'s value, recording the read in [reads]. */
    fun read(key: String, reads: ReadSet?): OpenUIValue? {
        track(key, reads)
        return store.get(key)
    }

    /** Records a dependency on [key] in [reads] and in the current snapshot observer, without reading the value. */
    fun track(key: String, reads: ReadSet?) {
        val cell = cell(key)
        reads?.add(cell)
        cell.intValue
    }

    /** Records a read of field [name] of form [form]. */
    fun readField(form: String, name: String, reads: ReadSet?) {
        val cell = fieldCells.getOrPut(form) { HashMap() }.getOrPut(name) { mutableIntStateOf(0) }
        reads?.add(cell)
        cell.intValue
    }

    private fun cell(key: String): MutableIntState = cells.getOrPut(key) { mutableIntStateOf(0) }

    /** lang-core store.set; true when the value changed (the caller then reports the update). */
    fun set(key: String, value: OpenUIValue, pristine: Boolean = false): Boolean {
        if (!store.set(key, value, pristine)) return false
        changed(key)
        return true
    }

    /** Writes [formValue] under [form] for an edit of its field [name]: only that field's readers rerun. */
    fun setField(form: String, name: String, formValue: OpenUIValue): Boolean {
        if (!store.set(form, formValue)) return false
        cells[form]?.let { it.intValue++ }
        fieldCells[form]?.get(name)?.let { it.intValue++ }
        return true
    }

    /** lang-core store.initialize: declared defaults and persisted bindings. Never reported as an update. */
    fun initialize(defaults: OpenUIObject, persisted: OpenUIObject) {
        val before = store.snapshot
        if (!store.initialize(defaults, persisted)) return
        val after = store.snapshot
        for (key in after.keys) if (before[key] !== after[key]) changed(key)
    }

    private fun changed(key: String) {
        cells[key]?.let { it.intValue++ }
        fieldCells[key]?.values?.forEach { it.intValue++ }
    }

    /** The store snapshot (lang-core getSnapshot). */
    val snapshot: OpenUIObject get() = store.snapshot

    /**
     * The state the evaluator reads (react-lang getState: unwrapFieldValue): a top-level
     * `{value: x}` entry reads as `x`. Copied only when such an entry exists; cached per snapshot.
     */
    fun evaluationState(): OpenUIObject {
        val snap = store.snapshot
        if (snap === unwrappedFrom) return unwrapped!!
        var copy: ArrayList<Pair<String, OpenUIValue>>? = null
        val keys = snap.keys
        for (i in keys.indices) {
            val v = snap[keys[i]]!!
            val inner = (v as? OpenUIObject)?.get("value")
            if (inner != null && copy == null) {
                copy = ArrayList(keys.size)
                for (j in 0 until i) copy.add(keys[j] to snap[keys[j]]!!)
            }
            copy?.add(keys[i] to (inner ?: v))
        }
        val out = if (copy == null) snap else objectValue(copy)
        unwrapped = out
        unwrappedFrom = snap
        return out
    }
}
