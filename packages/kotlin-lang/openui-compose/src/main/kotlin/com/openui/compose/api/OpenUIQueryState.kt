package com.openui.compose

import androidx.compose.runtime.Immutable
import com.openui.lang.OpenUIError

/**
 * Query state of one message (react-lang `useRendererQuery()`, RendererQueryState): whether a query is
 * loading, the failed queries (whose defaults must not be presented as current data), [retry] and [refresh].
 * [OpenUIView]'s `content` slot reads it as `query`, a component as [LocalOpenUIQuery].
 */
@Immutable
public class OpenUIQueryState internal constructor(
    public val isLoading: Boolean,
    public val errors: List<OpenUIError>,
    /** Runs every query again, unless one is still loading; null without a Query (react-lang `refresh`). */
    public val refresh: (() -> Unit)?,
    private val onRetry: () -> Unit,
) {
    /** A failed query is fetching again (react-lang `isRetrying`). */
    public val isRetrying: Boolean get() = errors.isNotEmpty() && isLoading

    /** Fetches the failed queries again (react-lang `retry`, what `Renderer.Retry` presses); nothing while the message streams. */
    public fun retry(): Unit = onRetry()

    override fun equals(other: Any?): Boolean = other is OpenUIQueryState &&
        other.isLoading == isLoading && other.errors == errors && (other.refresh == null) == (refresh == null)
    override fun hashCode(): Int = (isLoading.hashCode() * 31 + errors.hashCode()) * 31 + (refresh == null).hashCode()

    internal companion object {
        val Idle: OpenUIQueryState = OpenUIQueryState(false, emptyList(), null) {}
    }
}
