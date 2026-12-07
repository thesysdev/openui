package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.RememberObserver
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import com.openui.lang.OpenUIException

/**
 * The state of one message (bindings and form fields), kept across recompositions, configuration
 * changes and process death: `OpenUIView(..., state = rememberOpenUIState(saved))`. The view restores
 * it when it starts and updates it on every user edit and state change an action makes.
 * Persist [toJson] to keep a message's state with the conversation, and pass it back as `saved`.
 *
 * The holder also keeps the message's runtime (fetched query results, mutation results, a plan
 * waiting on a mutation) in memory, never in the Bundle, for as long as the holder is kept: a view that
 * leaves and comes back with the same holder (a lazy list scrolled the message away and back) shows
 * them without fetching again. Kept means remembered by [rememberOpenUIState] somewhere still composed,
 * or made with the public constructor (a ViewModel's, which also survives rotation) and not [close]d.
 */
@Stable
public class OpenUIState internal constructor(initial: OpenUIStateSnapshot, private val appOwned: Boolean) : AutoCloseable {
    /**
     * A holder the app keeps itself, for example in a ViewModel per message (`addCloseable(holder)`,
     * so it is closed with the ViewModel). [saved] is a state persisted earlier with [toJson].
     */
    public constructor(saved: String? = null) : this(parse(saved), appOwned = true)

    private val current = mutableStateOf(initial)

    /** The message's runtime, kept with the holder (see the class comment). */
    internal var session: OpenUISession? = null
    private var leases = 0
    private var closed = false

    /** Something still keeps this holder: a composed [rememberOpenUIState], or the app until [close]. */
    internal val isKept: Boolean get() = leases > 0 || (appOwned && !closed)

    /**
     * The app no longer keeps the holder (call it when the message is discarded; a ViewModel's
     * `addCloseable` does): once no view shows the message, its pending plans, fetches and timers stop.
     */
    override fun close() {
        closed = true
        releaseIfUnused()
    }

    /** A [rememberOpenUIState] that returned this holder entered or left the composition. */
    internal fun leased(delta: Int) {
        leases += delta
        releaseIfUnused()
    }

    private fun releaseIfUnused() {
        val s = session ?: return
        if (!isKept && s.ownerViews == 0 && s.stateHolder === this) s.deactivate()
    }

    /** The state now; snapshot-observable. */
    public val snapshot: OpenUIStateSnapshot get() = current.value

    /** The state as JSON (`$` keys are bindings, the others form fields). */
    public fun toJson(): String = current.value.toJson()

    internal fun update(state: OpenUIStateSnapshot) { current.value = state }

    /**
     * A new `saved` reached [rememberOpenUIState]: loaded into this holder (and its message) while the user
     * has not edited the message, ignored after. The holder stays the same, so an app saving every change
     * back (`onStateUpdate`) keeps the message's runtime and its running plans.
     */
    internal fun savedArrived(saved: OpenUIStateSnapshot) {
        val s = session
        if (s == null) { if (saved.keys.isNotEmpty()) update(saved); return }
        if (s.loadSavedState(saved)) update(saved)
    }

    public companion object {
        /**
         * The largest state, in characters of JSON, saved in the instance-state Bundle (8 KB in the
         * Bundle's parcel, two bytes a character). A larger state is not saved there: many messages
         * each saving a large state would push the Bundle over the binder limit, which crashes the app.
         * The app's own persistence ([toJson], passed back as `saved`) is the source of truth; the
         * Bundle is only a cache for configuration changes and process death. A message whose state
         * grows past the cap reports a `size-limit` warning through `onError`.
         */
        public const val MaxSavedChars: Int = 4_096

        /** Saves the holder as its JSON, up to [MaxSavedChars]; a larger state is not saved (the message reports it). */
        public val Saver: Saver<OpenUIState, String> = Saver(
            save = { holder -> holder.toJson().takeIf { it.length <= MaxSavedChars } },
            restore = { OpenUIState(parse(it), appOwned = false) },
        )

        internal fun parse(json: String?): OpenUIStateSnapshot =
            if (json.isNullOrEmpty()) OpenUIStateSnapshot.Empty else try { OpenUIStateSnapshot.fromJson(json) } catch (_: OpenUIException) { OpenUIStateSnapshot.Empty }
    }
}

/**
 * A message's state holder, saved with the composition ([rememberSaveable]): pass it to [OpenUIView]
 * as `state`. [saved] is a state persisted earlier with [OpenUIState.toJson] (invalid JSON, or JSON
 * that is not an object, starts empty). The holder is the same for every [saved]: a new one loads into the message while
 * the user has not edited it yet (so `saved` may arrive after the message is first shown), and saving each change
 * back from `onStateUpdate` keeps the message's runtime (its query results and running plans).
 *
 * What the app persists is the source of truth: the instance-state Bundle is a cache for configuration
 * changes and process death, and a state over [OpenUIState.MaxSavedChars] is not put in it: the
 * message then reports a `size-limit` warning through `onError`, so persist that state yourself.
 */
@Composable
public fun rememberOpenUIState(saved: String? = null): OpenUIState {
    val holder = rememberSaveable(saver = OpenUIState.Saver) { OpenUIState(OpenUIState.parse(saved), appOwned = false) }
    remember(holder) { HolderLease(holder) }
    // One holder for the message, whatever `saved` becomes: a later one loads into it (a state the app loaded
    // late), and the app's own save of a change (the usual echo) changes nothing.
    val last = remember(holder) { arrayOf(saved) }
    SideEffect {
        if (last[0] != saved) {
            last[0] = saved
            holder.savedArrived(OpenUIState.parse(saved))
        }
    }
    return holder
}

/** Keeps [holder] (and its message's runtime) while this call stays in the composition. */
private class HolderLease(private val holder: OpenUIState) : RememberObserver {
    override fun onRemembered() = holder.leased(+1)
    override fun onForgotten() = holder.leased(-1)
    override fun onAbandoned() = Unit
}
