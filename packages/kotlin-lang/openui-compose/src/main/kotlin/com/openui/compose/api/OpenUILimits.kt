package com.openui.compose

import androidx.compose.runtime.Immutable

/**
 * The resource limits of one session (fixed: apps do not configure them). Past a limit the renderer draws what fits
 * and reports a structured `size-limit` or `depth-limit` error through `onError`; it never
 * crashes or hangs. One owner: the session applies them while it builds its node tree.
 */
@Immutable
internal data class OpenUILimits(
    /** UTF-8 bytes of message text parsed; the rest is ignored. */
    val messageBytes: Int = 1_048_576,
    /** Child entries (components and strings) in one message. */
    val nodes: Int = 10_000,
    /** Characters of one displayed text: a string prop, a string in an array, a value shown as text. */
    val textCharacters: Int = 65_536,
    /** The shortest `refreshInterval` a query may poll at, in seconds; shorter ones use this. */
    val minRefreshSeconds: Double = 1.0,
    /** Queries of one message that poll (`refreshInterval`), in statement order; later ones are fetched without polling. */
    val pollingQueries: Int = 20,
) {
    companion object {
        /** The one nesting budget shared with the parser: levels of components and arrays. */
        const val NESTING_LIMIT: Int = LANG_NESTING_LIMIT

        val Default: OpenUILimits = OpenUILimits()
    }
}
