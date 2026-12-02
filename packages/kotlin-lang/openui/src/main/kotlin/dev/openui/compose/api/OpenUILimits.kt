package dev.openui.compose

import androidx.compose.runtime.Immutable

/**
 * The resource limits of one session. Past a limit the renderer draws what fits
 * and reports a structured `size-limit` or `depth-limit` error through `onError`; it never
 * crashes or hangs. One owner: the session applies them while it builds its node tree.
 */
@Immutable
public data class OpenUILimits(
    /** UTF-8 bytes of message text parsed; the rest is ignored. */
    val messageBytes: Int = 1_048_576,
    /** Child entries (components and strings) in one message. */
    val nodes: Int = 10_000,
    /** Characters of one displayed text: a string prop, a string in an array, a value shown as text. */
    val textCharacters: Int = 65_536,
    /** The shortest `refreshInterval` a query may poll at, in seconds; shorter ones use this. */
    val minRefreshSeconds: Double = 1.0,
) {
    public companion object {
        /** The one nesting budget shared with the parser: levels of components and arrays. */
        public const val NESTING_LIMIT: Int = LANG_NESTING_LIMIT

        public val Default: OpenUILimits = OpenUILimits()
    }
}
