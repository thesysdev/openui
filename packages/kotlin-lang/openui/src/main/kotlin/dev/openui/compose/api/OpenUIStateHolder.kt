package dev.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable

/**
 * The state of one message (bindings and form fields), kept across recompositions, configuration
 * changes and process death: `OpenUIView(..., state = rememberOpenUIState(saved))`. The view restores
 * it when it starts and updates it on every user edit and state change an action makes.
 * Persist [toJson] to keep a message's state with the conversation, and pass it back as `saved`.
 */
@Stable
public class OpenUIStateHolder internal constructor(initial: OpenUIState) {
    private val current = mutableStateOf(initial)

    /** The state now; snapshot-observable. */
    public val state: OpenUIState get() = current.value

    /** The state as JSON (`$` keys are bindings, the others form fields). */
    public fun toJson(): String = current.value.toJson()

    internal fun update(state: OpenUIState) { current.value = state }

    public companion object {
        /**
         * The largest state, in characters of JSON, saved in the instance-state Bundle (8 KB in the
         * Bundle's parcel, two bytes a character). A larger state is not saved there: many messages
         * each saving a large state would push the Bundle over the binder limit, which crashes the app.
         * The app's own persistence ([toJson], passed back as `saved`) is the source of truth; the
         * Bundle is only a cache for configuration changes and process death. A message whose state
         * grows past the cap reports a `size-limit` warning through `onError`.
         */
        public const val MAX_SAVED_CHARS: Int = 4_096

        /** Saves the holder as its JSON, up to [MAX_SAVED_CHARS]; a larger state is not saved (the message reports it). */
        public val Saver: Saver<OpenUIStateHolder, String> = Saver(
            save = { holder -> holder.toJson().takeIf { it.length <= MAX_SAVED_CHARS } },
            restore = { OpenUIStateHolder(parse(it)) },
        )

        internal fun parse(json: String?): OpenUIState =
            if (json.isNullOrEmpty()) OpenUIState.EMPTY else try { OpenUIState.fromJson(json) } catch (_: OpenUIException) { OpenUIState.EMPTY }
    }
}

/**
 * A message's state holder, saved with the composition ([rememberSaveable]): pass it to [OpenUIView]
 * as `state`. [saved] is a state persisted earlier with [OpenUIStateHolder.toJson] (invalid JSON, or JSON
 * that is not an object, starts empty); a new [saved] makes a new holder from it, and the view loads it into the message while the
 * user has not edited it yet (so `saved` may arrive after the message is first shown).
 *
 * What the app persists is the source of truth: the instance-state Bundle is a cache for configuration
 * changes and process death, and a state over [OpenUIStateHolder.MAX_SAVED_CHARS] is not put in it: the
 * message then reports a `size-limit` warning through `onError`, so persist that state yourself.
 */
@Composable
public fun rememberOpenUIState(saved: String? = null): OpenUIStateHolder =
    rememberSaveable(saved, saver = OpenUIStateHolder.Saver) { OpenUIStateHolder(OpenUIStateHolder.parse(saved)) }
