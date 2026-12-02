package dev.openui.compose.runtime

import androidx.compose.runtime.State

/**
 * The snapshot states one component run read through its context (lazy getters: streaming,
 * query state, bindings, field values and errors). A component's content lambda is its own
 * Compose restart scope; NodeHost reads the same states again after the lambda returns, so a
 * change restarts NodeHost too, which runs the lambda once and reports one render. Sealed after
 * that replay, so a rerun of the lambda alone cannot grow it.
 */
internal class ReadSet {
    private var states: ArrayList<State<*>>? = null
    private var sealed = false

    fun add(state: State<*>) {
        if (sealed) return
        val list = states ?: ArrayList<State<*>>(2).also { states = it }
        for (s in list) if (s === state) return
        list.add(state)
    }

    /** Reads every recorded state in the caller's scope, then seals the set. */
    fun replay() {
        states?.forEach { it.value }
        sealed = true
    }
}

/**
 * What one run of a component's entry declared through its context: type-mismatch reports
 * (rounding and union warnings, keyed by component instance and prop) and "draws nothing".
 * NodeHost hands it to the session after the run.
 */
internal class NodeRun {
    var reports: LinkedHashMap<String, dev.openui.compose.OpenUIError>? = null
    var drawsNothing: Boolean = false

    /** A required prop of the component had no value (OpenUIComponentContext.markPending): it draws nothing this run. */
    var pending: Boolean = false

    /**
     * Set by NodeHost after the entry's run: a report made later, by a rerun of the component's
     * own lambda (state it remembers itself), is handed to the session through this.
     */
    var afterRun: (() -> Unit)? = null

    fun changed() { afterRun?.invoke() }
}
