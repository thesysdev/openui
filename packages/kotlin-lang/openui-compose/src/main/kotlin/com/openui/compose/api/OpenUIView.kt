package com.openui.compose

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.State
import kotlinx.coroutines.Dispatchers
import kotlin.coroutines.ContinuationInterceptor
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import com.openui.compose.view.LoadingFrame
import com.openui.compose.view.LocalSession
import com.openui.compose.view.NodeHost
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIInternalApi


// Parity: react-lang Renderer (RendererProps; `content` is Renderer's slots, `onStateUpdate` RendererProps'
// onStateUpdate). As react-lang, the renderer opens no link itself (OpenUrl reaches onAction).
/**
 * Draws one OpenUI message with the components of [library], updating as [source] streams in.
 *
 * The first composition parses [source] at once, so the first frame already shows the message. The
 * renderer has no theme: the component library draws its own look. The latest callbacks and tools are
 * used when they fire, so new lambdas on every recomposition cost nothing. The message's runtime
 * (query and mutation results, pending plans) lives with [state] while that state is kept, else with
 * this composable: when it leaves the composition and nothing keeps its state, fetches and plans stop.
 *
 * @param source the message text received so far.
 * @param isStreaming whether the model is still writing the message.
 * @param library the components the message is drawn with; build it once and share it.
 * @param modifier the modifier applied to the message's layout.
 * @param state the message's state (`rememberOpenUIState(saved)`), restored when the message starts and
 *   updated on every change; persist `state.toJson()`. Without it the state lives as long as this
 *   composable. See [OpenUIState].
 * @param tools your tool handlers (`openUITools { ... }`) for `Query` and `Mutation`. A call to a tool
 *   they do not answer reports a `tool-not-found` error through [onError]. A mutation's tool call is not
 *   cancelled when the message leaves the composition.
 * @param actions typed handlers of the library's custom actions
 *   (`openUIActions { on(CopyToClipboardAction) { ... } }`); a handled action does not reach [onAction].
 * @param onAction called for presses the app handles: continue the conversation, open a link
 *   ([OpenUIActionEvent.OpenUrl]; the renderer opens no link itself), a custom action without a handler.
 * @param onError called with the message's structured errors after the stream ends.
 * @param onStateUpdate called with the state after every change, to persist it yourself.
 * @param content the message's layout. Without it the message is shown as
 *   [OpenUIViewScope.DefaultContent]; with it, compose [OpenUIViewScope.Content] with your own loading
 *   and failure UI from [OpenUIViewScope.query]. The slots stack top to bottom in a column.
 */
@Composable
public fun OpenUIView(
    source: String,
    isStreaming: Boolean,
    library: OpenUILibrary,
    modifier: Modifier = Modifier,
    state: OpenUIState? = null,
    tools: OpenUIToolProvider? = null,
    actions: OpenUIActionHandlers? = null,
    onAction: (OpenUIActionEvent) -> Unit = {},
    onError: (List<OpenUIError>) -> Unit = {},
    onStateUpdate: (OpenUIStateSnapshot) -> Unit = {},
    content: (@Composable OpenUIViewScope.() -> Unit)? = null,
) {
    val session = rememberSession(library, tools, onAction, onError, onStateUpdate, source, isStreaming, state, actions)
    SideEffect { session.update(source, isStreaming) }
    SessionView(session, modifier, content)
}

// Parity: react-lang Renderer's slots (useRendererQuery, Renderer.Content, Renderer.DefaultContent).
/**
 * The scope of [OpenUIView]'s `content`: the message's query state and its content, to compose with
 * your own loading and failure UI.
 */
@Stable
public interface OpenUIViewScope {
    /** Query loading, failures and retry; snapshot-observable. */
    public val query: OpenUIQueryState

    /** Draws the message: dimmed while a query loads, kept but hidden while one has failed. */
    @Composable
    public fun Content(modifier: Modifier = Modifier)

    /** Draws what [OpenUIView] shows without `content`: the message, dimmed under a spinner while a query loads. */
    @Composable
    public fun DefaultContent(modifier: Modifier = Modifier)
}

/**
 * A session for [library] (a new library makes a new session): the one [state] keeps when it has one
 * for that library, else a new one. When this call leaves the composition the session stops, unless
 * its holder is still kept ([OpenUISession.lastViewLeft]).
 */
@Composable
internal fun rememberOpenUISession(
    library: OpenUILibrary,
    state: OpenUIState? = null,
    tools: OpenUIToolProvider? = null,
    actions: OpenUIActionHandlers? = null,
    onAction: (OpenUIActionEvent) -> Unit = {},
    onError: (List<OpenUIError>) -> Unit = {},
    onStateUpdate: (OpenUIStateSnapshot) -> Unit = {},
): OpenUISession = rememberSession(library, tools, onAction, onError, onStateUpdate, null, true, state, actions)

/** [rememberOpenUISession], parsing [source] (when given) at creation so the first frame shows it. */
@Composable
private fun rememberSession(
    library: OpenUILibrary,
    tools: OpenUIToolProvider?,
    onAction: (OpenUIActionEvent) -> Unit,
    onError: (List<OpenUIError>) -> Unit,
    onStateUpdate: (OpenUIStateSnapshot) -> Unit,
    source: String?,
    isStreaming: Boolean,
    state: OpenUIState?,
    actions: OpenUIActionHandlers?,
): OpenUISession {
    val dispatcher = rememberCoroutineScope().coroutineContext[ContinuationInterceptor] ?: Dispatchers.Main
    // The latest tools and actions, read when a tool is called or an action fires: a new
    // `openUITools { }` / `openUIActions { }` on every recomposition reaches no reader.
    val latestTools = rememberUpdatedState(tools)
    val latestActions = rememberUpdatedState(actions)
    val stableTools = remember { LatestTools(latestTools) }
    val passedTools = if (tools == null) null else stableTools
    val session = remember(library) {
        // A view that comes back with the same holder (a lazy list scrolled it away and back) gets the
        // message's runtime back: no fetch again, mutation results kept.
        state?.session?.takeIf { it.library === library }?.also { it.actionHandlersState = latestActions }
            ?: OpenUISession(library, passedTools, state?.snapshot?.takeIf { it.keys.isNotEmpty() }, OpenUILimits.Default,
                onAction, onError, onStateUpdate, dispatcher).also {
                it.stateHolder = state
                it.actionHandlersState = latestActions
                if (source != null) it.prime(source, isStreaming)
            }
    }
    SideEffect {
        session.setLatest(passedTools, onAction, onError, onStateUpdate)
        // A new holder (a saved state the app loaded late): its state is the message's, unless the
        // user has edited it already.
        if (state != null && state !== session.stateHolder) session.loadSavedState(state.snapshot)
        // The session moves to a new holder with its state (a holder per saved value).
        session.stateHolder?.let { if (it !== state && it.session === session) it.session = null }
        session.stateHolder = state
        if (state != null && state.session !== session) {
            // A new library replaced the holder's session: the old one is no view's any more.
            state.session?.let { if (it.ownerViews == 0) it.deactivate() }
            state.session = session
        }
        session.actionHandlersState = latestActions
        session.release()
    }
    DisposableEffect(session) {
        session.viewAttached()
        onDispose { if (--session.ownerViews == 0) session.lastViewLeft() }
    }
    return session
}

/** Shows a session the harness owns, as [OpenUIView] shows its own. It never deactivates the session. Harness only. */
@OpenUIInternalApi
@Composable
public fun OpenUIView(session: OpenUISession, modifier: Modifier = Modifier) {
    SessionView(session, modifier, null)
}

@Composable
private fun SessionView(session: OpenUISession, modifier: Modifier, content: (@Composable OpenUIViewScope.() -> Unit)?) {
    val scope = remember(session) { ViewScope(session) }
    DisposableEffect(session) {
        session.views++
        onDispose {
            // No view is left to draw the frame the fetches wait for.
            if (--session.views == 0) session.frameDrawn()
        }
    }
    // Read so that fetches held for the next frame (the stream ended) start once it is drawn.
    session.frameSignal.value
    SideEffect { session.frameDrawn() }
    CompositionLocalProvider(
        LocalSession provides session,
        ProvidedOpenUIIsStreaming provides session.isStreaming, ProvidedOpenUIQueryLoading provides session.query.isLoading,
        ProvidedOpenUIQuery provides session.query,
    ) {
        // The slots stack top to bottom, as react Renderer's children do in block layout, so a Retry
        // next to Content() is not drawn over the failure message.
        if (content == null) scope.DefaultContent(modifier)
        else Column(modifier) { scope.content() }
    }
}

private class ViewScope(private val session: OpenUISession) : OpenUIViewScope {
    override val query: OpenUIQueryState get() = session.query

    @Composable
    override fun Content(modifier: Modifier) {
        val root = session.rootNode ?: return
        val q = session.query
        // react-lang `hidden` while a query has failed: kept (its state too) but not drawn.
        val hidden = if (q.errors.isEmpty()) Modifier else Modifier.layout { m, c -> m.measure(c); layout(0, 0) {} }
        LoadingFrame(q.isLoading, modifier.fillMaxWidth().then(hidden), spinner = false) { key(root.id) { NodeHost(root) } }
    }

    @Composable
    override fun DefaultContent(modifier: Modifier) {
        val root = session.rootNode
        // The root spans the full width, as a block-level box does in react-ui.
        LoadingFrame(session.query.isLoading, modifier.fillMaxWidth()) {
            if (root != null) key(root.id) { NodeHost(root) }
        }
    }
}

/** The tool provider an [OpenUIView] gives its session: one object for its life, calling the latest tools passed. */
internal class LatestTools(private val latest: State<OpenUIToolProvider?>) : OpenUIToolProvider {
    override suspend fun call(name: String, arguments: OpenUIValue): OpenUIValue =
        (latest.value ?: throw OpenUIToolNotFoundException(name)).call(name, arguments)
}
