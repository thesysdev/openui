package com.openui.compose

import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.referentialEqualityPolicy
import com.openui.compose.runtime.Actions
import com.openui.compose.runtime.Fields
import com.openui.compose.runtime.Forms
import com.openui.compose.runtime.Node
import com.openui.compose.runtime.NodeTree
import com.openui.compose.runtime.StateStore
import com.openui.compose.runtime.queries.QueryHost
import com.openui.compose.runtime.queries.QueryManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.launch
import kotlin.coroutines.CoroutineContext
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIInternalApi

/**
 * One message's runtime (react-lang useOpenUIState + Renderer): its text, parse, state, queries,
 * actions and errors. [OpenUIView] owns one. Harness only (OpenUI's own tests feed text imperatively
 * with [append] and [finish] and show it with `OpenUIView(session)`): not public API.
 *
 * Main thread only; callbacks run on the main thread, after the state they report is written.
 * How a chunk becomes views: [append] buffers it; once per main-loop turn the buffer is parsed
 * (one streaming parse), and one refresh evaluates the root against the state, rebuilds the node
 * tree (unchanged subtrees are kept by identity), evaluates queries once the stream has ended,
 * and publishes errors. Compose redraws only the nodes whose content changed.
 */
@Stable
@OpenUIInternalApi
public class OpenUISession internal constructor(
    public val library: OpenUILibrary,
    tools: OpenUIToolProvider?,
    initialState: OpenUIStateSnapshot?,
    internal val limits: OpenUILimits,
    onAction: (OpenUIActionEvent) -> Unit,
    onError: (List<OpenUIError>) -> Unit,
    onStateUpdate: (OpenUIStateSnapshot) -> Unit,
    coroutineContext: CoroutineContext,
) {
    public constructor(
        library: OpenUILibrary,
        tools: OpenUIToolProvider? = null,
        initialState: OpenUIStateSnapshot? = null,
        onAction: (OpenUIActionEvent) -> Unit = {},
        onError: (List<OpenUIError>) -> Unit = {},
        onStateUpdate: (OpenUIStateSnapshot) -> Unit = {},
        /** Where fetches, plans and timers run (default the main dispatcher). */
        coroutineContext: CoroutineContext = Dispatchers.Main,
    ) : this(library, tools, initialState, OpenUILimits.Default, onAction, onError, onStateUpdate, coroutineContext)

    // ---- Callbacks: the latest ones, read when they fire (React's propsRef). ----
    private var provider: OpenUIToolProvider? = tools
    internal var onAction: (OpenUIActionEvent) -> Unit = onAction
    internal var onError: (List<OpenUIError>) -> Unit = onError
    internal var onStateUpdate: (OpenUIStateSnapshot) -> Unit = onStateUpdate

    internal val scope: CoroutineScope = CoroutineScope(SupervisorJob() + coroutineContext)

    /** Mutation tool calls: a scope that is never cancelled (see QueryHost.mutationScope). */
    private val mutationScope: CoroutineScope = CoroutineScope(SupervisorJob() + coroutineContext)

    /** Moves when the message is replaced or the session is deactivated: older plans stop. */
    internal var generation: Int = 0
        private set
    private var active = true

    /** False after [deactivate] until [activate]. */
    internal val isActive: Boolean get() = active

    internal val store = StateStore()
    internal val tree = NodeTree(library, limits, store)
    internal val forms = Forms()
    internal val actions = Actions(this)
    internal val queries = QueryManager(object : QueryHost {
        override val provider: OpenUIToolProvider? get() = this@OpenUISession.provider
        override val scope: CoroutineScope get() = this@OpenUISession.scope
        override val mutationScope: CoroutineScope get() = this@OpenUISession.mutationScope
        override val minRefreshSeconds: Double get() = limits.minRefreshSeconds
        override val pollingQueries: Int get() = limits.pollingQueries
        override fun queriesChanged() = requestRefresh()
    })

    // ---- Observed by the views ----
    private val rootState: MutableState<Node?> = mutableStateOf(null, referentialEqualityPolicy())
    private val streamingState = mutableStateOf(true)
    private val queryState = mutableStateOf(OpenUIQueryState.Idle)
    private val errorsState = mutableStateOf(emptyList<OpenUIError>(), referentialEqualityPolicy())

    internal val rootNode: Node? get() = rootState.value

    /** The root component now, for the harness (an observer walks the tree from it); null before the first statement. */
    @OpenUIInternalApi
    public val rootInfo: OpenUINodeInfo? get() = rootState.value?.info
    internal val streamingSignal: State<Boolean> get() = streamingState
    /** The query state as a snapshot state a run can depend on. A test hook (RenderCountTest). */
    internal val querySignal: State<OpenUIQueryState> get() = queryState

    /** True while the message is still streaming (react-lang `isStreaming`); snapshot-observable. */
    public val isStreaming: Boolean get() = streamingState.value

    /** Query loading and failures (react-lang Renderer RendererQueryState); snapshot-observable. */
    public val query: OpenUIQueryState get() = queryState.value

    /** The last list passed to onError; snapshot-observable. */
    public val errors: List<OpenUIError> get() = errorsState.value

    /** The current state (react-lang store snapshot), to persist and pass back as `initialState`. */
    public val state: OpenUIStateSnapshot get() = OpenUIStateSnapshot(store.snapshot)

    /**
     * The tool provider. Setting it (an app switching accounts) drops every cached result and
     * refetches from the new one; a provider rebuilt on every recomposition of [OpenUIView] does not.
     */
    public var tools: OpenUIToolProvider?
        get() = provider
        set(value) {
            provider = value
            queries.reset()
            requestRefresh()
        }

    // ---- Text ----
    private val text = StringBuilder()
    private val buffer = StringBuilder()
    private var flushScheduled = false
    private var ended = false
    private var acceptedBytes = 0
    private var byteLimitHit = false
    private var stream: LangStreamParser? = null
    internal var result: LangParseResult? = null
        private set
    private var lastSource: String? = null
    private var lastStreaming = true

    // ---- State restore (react-lang: $ keys are bindings, the rest is form state) ----
    private var persisted: OpenUIObject = EMPTY_OBJECT
    private var lastDeclarations: OpenUIObject? = null

    init {
        if (initialState != null) restore(initialState)
    }

    private fun restore(initial: OpenUIStateSnapshot) {
        val bindings = ArrayList<Pair<String, OpenUIValue>>()
        for (key in initial.keys) {
            val v = initial[key] ?: continue
            if (key.startsWith("$")) bindings.add(key to v) else store.set(key, v)
        }
        persisted = objectValue(bindings)
        lastDeclarations = null
    }

    /** Appends a chunk of the streamed message. Parsed once per main-loop turn, with any other chunks. */
    public fun append(delta: String) {
        lastSource = null
        appendText(delta)
    }

    private fun appendText(delta: String) {
        val accepted = accept(delta)
        if (accepted.isEmpty()) return
        ended = false
        if (!streamingState.value) streamingState.value = true
        buffer.append(accepted)
        scheduleFlush()
    }

    private fun scheduleFlush() {
        if (flushScheduled || !active) return
        flushScheduled = true
        scope.launch { flush() }
    }

    private fun flush() {
        flushScheduled = false
        if (buffer.isEmpty()) return
        transaction {
            val delta = buffer.toString()
            buffer.setLength(0)
            text.append(delta)
            parseSafely { stream?.push(delta) ?: library.built.lang.stream().also { stream = it }.set(text.toString()) }
            dirty = true
        }
    }

    /** True while callbacks and fetches wait for the composition that created the session to commit. */
    private var holding = false

    /**
     * Parses [source] at once, while the view that owns the session composes for the first time,
     * so the first frame shows the message. Callbacks and fetches wait for [release].
     */
    internal fun prime(source: String, isStreaming: Boolean) {
        holding = true
        replace(source, isStreaming)
    }

    /** The owning composition committed: queued callbacks run and fetches start. */
    internal fun release() {
        if (!holding) return
        holding = false
        settle()
    }

    /** Ends the stream: buffered text is parsed first, queries start, errors are reported. */
    public fun finish() {
        if (ended && buffer.isEmpty()) return
        ended = true
        transaction {
            val delta = buffer.toString()
            buffer.setLength(0)
            text.append(delta)
            val s = stream
            // A message that never streamed (a stored one) goes through the stream parser too (react-lang sp.set).
            parseSafely {
                if (s != null) {
                    if (delta.isNotEmpty()) s.push(delta)
                    s.finish()
                } else library.built.lang.stream().set(text.toString(), complete = true)
            }
            stream = null
            streamingState.value = false
            holdFetchesForFrame()
            dirty = true
        }
    }

    /** Views showing this session ([SessionView]); while one is, fetches can wait for its next frame. */
    internal var views = 0

    /** Moves when the fetches wait for a view's next frame: the view recomposes and calls [frameDrawn]. */
    internal val frameSignal = mutableStateOf(0)
    private var waitingForFrame = false

    /**
     * The stream ended: the fetches it asks for start after a view has drawn the ended message
     * (react-lang evaluates queries in an effect, after that render), so that frame shows the
     * queries not loading yet.
     */
    private fun holdFetchesForFrame() {
        if (views == 0 || waitingForFrame) return
        waitingForFrame = true
        frameSignal.value++
    }

    /** A view committed a frame: held fetches start. */
    internal fun frameDrawn() {
        if (!waitingForFrame) return
        waitingForFrame = false
        if (holding) return
        settle()
    }

    /**
     * The message as a whole: appends when [source] extends the text so far, otherwise replaces
     * it. A call with the same text and flag does nothing. [OpenUIView] calls this on every change.
     */
    public fun update(source: String, isStreaming: Boolean) {
        if (source === lastSource && isStreaming == lastStreaming) return
        val last = lastSource
        // The new text against the last one passed (String.startsWith, a vectorised compare); only after
        // [append] against the text itself.
        val have = last?.length ?: (text.length + buffer.length)
        val extends = if (last != null) source.startsWith(last) else source.length >= have && extendsText(source)
        lastSource = source
        lastStreaming = isStreaming
        if (extends) {
            if (source.length > have) appendText(source.substring(have))
            if (!isStreaming) finish()
        } else replace(source, isStreaming)
    }

    private fun extendsText(source: String): Boolean {
        for (i in 0 until text.length) if (source[i] != text[i]) return false
        val off = text.length
        for (i in 0 until buffer.length) if (source[off + i] != buffer[i]) return false
        return true
    }

    /**
     * [source] replaces the text (an edit, or a regenerated message). As in react-lang, the query
     * manager carries over: a query whose tool and arguments did not change keeps its result and is
     * not fetched again, mutation results stay, and while the new text streams the views read the
     * results so far. Plans of the old text stop at their next step; validation errors are dropped;
     * the state is kept.
     */
    public fun replace(source: String, isStreaming: Boolean = false) {
        lastSource = source
        lastStreaming = isStreaming
        // One transaction: one refresh, on the new text.
        transaction {
            generation++
            flushScheduled = false
            forms.clearAll()
            componentReports.clear()
            text.setLength(0)
            buffer.setLength(0)
            acceptedBytes = 0
            byteLimitHit = false
            text.append(accept(source))
            ended = !isStreaming
            val s = library.built.lang.stream()
            stream = if (isStreaming) s else null
            parseSafely { s.set(text.toString(), complete = !isStreaming) }
            if (streamingState.value && !isStreaming) holdFetchesForFrame()
            streamingState.value = isStreaming
            dirty = true
        }
    }

    /** The parser's last exception (react-lang `parse-exception`), until a parse succeeds. */
    private var parseException: OpenUIError? = null

    /**
     * Runs [parse] into [result]. An exception (a parser bug on model text) is reported as react-lang's
     * `parse-exception` and, as react-lang's useOpenUIState, leaves no result (nothing is shown); the
     * stream parser is dropped, so the next text is parsed whole.
     */
    internal fun parseSafely(parse: () -> LangParseResult) {
        result = try {
            parse().also { parseException = null }
        } catch (e: Exception) {
            stream = null
            parseException = OpenUIError(ErrorSource.Parser, ErrorCode.ParseException, "Parser crashed: ${e.message ?: e.toString()}",
                hint = "The response may contain syntax the parser cannot handle")
            null
        }
    }

    /** The last element tree evaluated without an exception. */
    private var lastEvaluated: OpenUIElement? = null

    /**
     * Runs [evaluate]. An exception is reported as react-lang's `runtime-error` ("Prop evaluation failed")
     * into [errors], and the last good tree stays shown.
     */
    internal fun evaluateSafely(errors: ArrayList<OpenUIError>?, evaluate: () -> OpenUIElement?): OpenUIElement? = try {
        evaluate()
    } catch (e: Exception) {
        errors?.add(OpenUIError(ErrorSource.Runtime, ErrorCode.RuntimeError, "Prop evaluation failed: ${e.message ?: e.toString()}"))
        lastEvaluated
    }

    /** The part of [s] within [OpenUILimits.messageBytes] (UTF-8); past it the message is cut and `size-limit` reported. */
    private fun accept(s: String): String {
        if (byteLimitHit || s.isEmpty()) return ""
        val max = limits.messageBytes
        var bytes = acceptedBytes
        var i = 0
        while (i < s.length) {
            val c = s[i]
            val pair = Character.isHighSurrogate(c) && i + 1 < s.length && Character.isLowSurrogate(s[i + 1])
            val n = when {
                c.code < 0x80 -> 1
                c.code < 0x800 -> 2
                pair -> 4
                else -> 3
            }
            if (bytes + n > max) {
                byteLimitHit = true
                break
            }
            bytes += n
            i += if (pair) 2 else 1
        }
        acceptedBytes = bytes
        return if (i == s.length) s else s.substring(0, i)
    }

    // ---- Lifecycle ----

    /** Stops fetches, plans and timers (the message left the screen); the state and cached results are kept. */
    public fun deactivate() {
        if (!active) return
        active = false
        generation++
        flushScheduled = false
        waitingForFrame = false
        scope.coroutineContext.cancelChildren()
        queries.dispose()
    }

    /** Resumes after [deactivate]: buffered text is parsed and queries are evaluated again. */
    public fun activate() {
        if (active) return
        active = true
        queries.activate()
        if (buffer.isNotEmpty()) scheduleFlush()
        requestRefresh()
    }

    /** Fetches the failed queries again (react-lang retryQueries). */
    public fun retryQueries() {
        if (blocked) return
        transaction { queries.invalidate(queries.failedQueryIds().ifEmpty { return@transaction }) }
    }

    /** Runs every query again (react-lang refreshQueries); nothing while the message streams or a query is loading. */
    public fun refreshQueries() {
        if (blocked || queries.isAnyBusy()) return
        transaction { queries.invalidate(emptyList()) }
    }

    /** The provider last passed by the view, to tell a new one from an imperative [tools] set. */
    private var passedProvider: OpenUIToolProvider? = tools

    /**
     * The latest callbacks and provider from the view. A new provider object is
     * swapped in without a reset (React's stable provider ref) unless it goes to or from null.
     */
    internal fun setLatest(tools: OpenUIToolProvider?, onAction: (OpenUIActionEvent) -> Unit, onError: (List<OpenUIError>) -> Unit, onStateUpdate: (OpenUIStateSnapshot) -> Unit) {
        this.onAction = onAction
        this.onError = onError
        this.onStateUpdate = onStateUpdate
        // The same provider object (OpenUIView's, which calls the latest tools): nothing to do.
        if (tools === passedProvider) return
        passedProvider = tools
        val wasNull = provider == null
        provider = tools
        if (wasNull != (tools == null) && result != null) {
            // react-lang recreates its query manager only here.
            queries.reset()
            requestRefresh()
        }
    }

    // ---- The one refresh path ----

    /** True while the message streams: queries wait, nothing is reported, inputs are disabled. */
    internal val blocked: Boolean get() = streamingState.value

    private var depth = 0
    private var refreshing = false
    private var dirty = false
    private val callbacks = ArrayList<() -> Unit>()
    /** Queued onError calls: they run after the fetches a refresh starts (react-lang's effect order). */
    private val errorCallbacks = ArrayList<() -> Unit>()
    private var evaluationErrors: List<OpenUIError> = emptyList()
    private var reported: List<OpenUIError>? = null

    /** Runs [block]; the outermost transaction ends with one refresh if anything changed, then the callbacks. */
    internal fun transaction(block: () -> Unit) {
        depth++
        try {
            block()
        } finally {
            depth--
            if (depth == 0) endTransaction()
        }
    }

    private fun endTransaction() {
        if (dirty && !refreshing) refresh() else runCallbacks()
    }

    /** Something evaluation reads changed: refresh now, or at the end of the current transaction. */
    internal fun requestRefresh() {
        if (refreshing) return
        dirty = true
        if (depth == 0) refresh()
    }

    private fun refresh() {
        refreshing = true
        try {
            var rounds = 0
            val bound = 2 + (result?.queryStatements?.size ?: 0)
            while (dirty && rounds++ < bound) {
                dirty = false
                pass()
            }
            dirty = false
            publishErrors()
        } finally {
            refreshing = false
        }
        settle()
    }

    /**
     * After a refresh, in react-lang's order: onAction and onStateUpdate (called where they happen), then
     * the fetches the pass asks for start (an instant answer lands), then onError (an effect after that
     * render). What an answer changes is evaluated after that, so a query waiting on it starts after the
     * onError of the render before.
     */
    private fun settle() {
        runCallbacks(errors = false)
        if (!holding && !waitingForFrame && active) {
            depth++
            try { queries.startPending() } finally { depth-- }
        }
        runCallbacks()
        if (dirty && depth == 0 && !refreshing) refresh()
    }

    private fun pass() {
        val r = result
        if (r != null) {
            val declarations = r.stateDeclarations
            if (declarations !== lastDeclarations && declarations != lastDeclarations) {
                if (!blocked && active) {
                    // react-lang initializes the store in an effect after the render: that render (state not
                    // yet declared) is evaluated and its errors published first, so a function that reads `$n`
                    // runs, and reports, once the store holds `$n` (`[]`, then the error).
                    val early = ArrayList<OpenUIError>()
                    if (r.hasRoot) evaluateSafely(early) { r.evaluateRoot(context(early)) }
                    val before = store.snapshot
                    store.initialize(declarations, persisted)
                    if (store.snapshot != before) {
                        evaluationErrors = early
                        publishErrors()
                    }
                } else store.initialize(declarations, persisted)
            }
            lastDeclarations = declarations
        }
        val errors = ArrayList<OpenUIError>()
        val used = queries.results()
        val usedMutations = queries.mutationResults()
        val usedRegistered = queries.registered()
        val el = if (r != null && r.hasRoot) evaluateSafely(errors) { r.evaluateRoot(context(errors)) } else null
        lastEvaluated = el
        val node = tree.reconcile(el)
        if (rootState.value !== node) rootState.value = node
        evaluationErrors = errors
        if (!blocked && active) {
            queries.evaluateStatements(r?.queryStatements ?: emptyList(), r) { context(null) }
            val mutationNodes = r?.mutationStatements?.map { it.statementId to r.toMutationNode(it, context(null)).toolName } ?: emptyList()
            queries.registerMutations(mutationNodes)
            if (queries.results() != used || queries.mutationResults() != usedMutations || queries.registered() != usedRegistered) dirty = true
        }
        val hasQueries = !r?.queryStatements.isNullOrEmpty()
        val q = OpenUIQueryState(queries.isLoading(), queries.errors().filter { it.source == ErrorSource.Query },
            if (hasQueries) ::refreshQueries else null, ::retryQueries)
        if (q != queryState.value) queryState.value = q
    }

    /** A fresh evaluation context over the current state and results; errors go to [sink] (or nowhere). */
    internal fun context(sink: ArrayList<OpenUIError>?): LangContext =
        newContext(store.evaluationState(), queries.results(), queries.mutationResults(), queries.registered()) { sink?.add(it) }

    /**
     * react-lang useOpenUIErrors: nothing while streaming (one `[]` when a list, even an empty one, was
     * passed since the last stream began), else every error when the list changes.
     */
    private fun publishErrors() {
        if (streamingState.value) {
            if (reported != null) {
                reported = null
                errorsState.value = emptyList()
                errorCallbacks.add { onError(emptyList()) }
            }
            return
        }
        val list = ArrayList<OpenUIError>()
        val r = result
        // react-lang useOpenUIErrors: the parser's exception, else parse-failed for text without statements.
        parseException?.let(list::add)
        if (text.isNotEmpty() && parseException == null && (r == null || r.meta.statementCount == 0)) {
            list.add(OpenUIError(ErrorSource.Parser, ErrorCode.ParseFailed, "Response could not be parsed as valid openui-lang",
                hint = "The entire response must be valid openui-lang code starting with root = ${library.root}(...)"))
        }
        if (r != null) list.addAll(r.meta.errors)
        list.addAll(evaluationErrors)
        list.addAll(tree.limitErrors)
        // A child's report also reaches the parents that read it (OpenUIDecoder): one entry per key.
        val keys = HashSet<String>()
        for (m in componentReports.values) for ((k, e) in m) if (keys.add(k)) list.add(e)
        if (byteLimitHit) list.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
            "The message is longer than ${limits.messageBytes} bytes; the rest is not parsed"))
        if (stateTooLarge) list.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
            "The message's state is longer than ${OpenUIState.MaxSavedChars} characters of JSON: rememberOpenUIState no longer saves it for a configuration change",
            hint = "Persist the state yourself (onStateUpdate, or the holder's toJson()) and pass it back as rememberOpenUIState(saved)",
            severity = ErrorSeverity.Warning))
        list.addAll(queries.errors())
        if (list == reported) return
        reported = list
        errorsState.value = list
        errorCallbacks.add { onError(list) }
    }

    /** The type-mismatch reports (rounding and union warnings) components made in their last run, by node. */
    private val componentReports = LinkedHashMap<Node, Map<String, OpenUIError>>()

    /**
     * The type-mismatch reports [node] made in its last run (null or empty: none), called after the
     * composition commits. Errors are published again only when this changes the list.
     */
    internal fun setComponentReports(node: Node, reports: Map<String, OpenUIError>?) {
        val old = componentReports[node]
        if (reports.isNullOrEmpty()) {
            if (old == null) return
            componentReports.remove(node)
        } else {
            if (old == reports) return
            componentReports[node] = LinkedHashMap(reports)
        }
        if (refreshing || depth > 0) { dirty = true; return }
        publishErrors()
        runCallbacks()
    }

    /** [setComponentReports] from a component's own rerun (inside a composition): applied once the main loop is free. */
    internal fun postComponentReports(node: Node, reports: Map<String, OpenUIError>?) {
        val copy = reports?.let { LinkedHashMap(it) }
        scope.launch { setComponentReports(node, copy) }
    }

    /** Runs the queued onAction and onStateUpdate calls, then (with [errors]) the queued onError calls. */
    private fun runCallbacks(errors: Boolean = true) {
        if (holding) return
        // A message that left the screen tells the app nothing more.
        if (!active) {
            callbacks.clear()
            errorCallbacks.clear()
            return
        }
        if (callbacks.isNotEmpty()) {
            val run = ArrayList(callbacks)
            callbacks.clear()
            for (c in run) c()
        }
        // While fetches wait for a view's frame, onError waits with them (react runs both as effects after that render).
        if (!errors || waitingForFrame || errorCallbacks.isEmpty()) return
        val run = ArrayList(errorCallbacks)
        errorCallbacks.clear()
        for (c in run) c()
    }

    // ---- Writes and reads used by components, fields and actions ----

    /** A user or action write (react-lang store.set): one onStateUpdate when it changed the state. */
    internal fun writeState(key: String, value: OpenUIValue, pristine: Boolean = false) {
        transaction {
            if (store.set(key, value, pristine)) {
                // The user's value wins from now on: a later re-initialization (an edit of the message)
                // no longer restores the saved one over it.
                if (persisted[key] != null) persisted = OpenUIObject(persisted.keys.filter { it != key }.map { it to persisted[it]!! })
                stateChanged()
            }
        }
    }

    internal fun stateChanged() {
        dirty = true
        userEdited = true
        val snapshot = store.snapshot
        // The holder's Bundle copy stops past its cap: say so rather than drop the state silently.
        stateTooLarge = stateHolder != null && OpenUIStateSnapshot(snapshot).toJson().length > OpenUIState.MaxSavedChars
        callbacks.add {
            val s = OpenUIStateSnapshot(snapshot)
            stateHolder?.update(s)
            onStateUpdate(s)
        }
    }

    /** The holder [OpenUIView] keeps the state in (`rememberOpenUIState`), updated with every reported change. */
    internal var stateHolder: OpenUIState? = null

    /** [OpenUIView]s that own this session now (not the harness's `OpenUIView(session)`). */
    internal var ownerViews = 0

    /**
     * The last owning view left. A holder that is still kept (hoisted above a lazy list, or held by a
     * ViewModel) keeps the session going: only polling pauses, so plans, fetches and mutation results
     * go on and a view that comes back with the holder shows them. Otherwise the message is gone and
     * the session stops (react-lang unmount): pending plans stop, fetches and timers stop.
     */
    internal fun lastViewLeft() {
        if (stateHolder?.isKept == true) queries.pollingPaused = true else deactivate()
    }

    /** A view owns the session again. */
    internal fun viewAttached() {
        ownerViews++
        queries.pollingPaused = false
        activate()
    }

    /** The state is past [OpenUIState.MaxSavedChars]: the holder's Bundle copy no longer follows it. */
    private var stateTooLarge = false

    /** Whether a user edit or an action has changed the state of this message (one onStateUpdate or more). */
    private var userEdited = false

    /**
     * A saved state that arrived after the session started (a new [OpenUIState], for example
     * `rememberOpenUIState(saved)` once the app has loaded `saved`): loaded as the initial state was,
     * unless the state has already been edited (then the edits win). True when it was loaded.
     */
    internal fun loadSavedState(saved: OpenUIStateSnapshot): Boolean {
        if (userEdited || saved.keys.isEmpty()) return false
        transaction {
            restore(saved)
            dirty = true
        }
        return true
    }

    /**
     * Typed custom-action handlers (`openUIActions { ... }`), the latest passed to [OpenUIView] (held
     * with rememberUpdatedState, read when an action fires); a handled action does not reach onAction.
     */
    internal var actionHandlersState: androidx.compose.runtime.State<OpenUIActionHandlers?>? = null
    internal val actionHandlers: OpenUIActionHandlers? get() = actionHandlersState?.value

    internal fun queueAction(event: OpenUIActionEvent) {
        callbacks.add {
            if (event is OpenUIActionEvent.Custom && actionHandlers?.handle(library, event) == true) return@add
            onAction(event)
        }
    }

    /** Evaluates an action's value expression against the current state (lang-core evaluate). */
    internal fun evaluate(ast: LangAst): OpenUIValue = result?.evaluate(ast, context(null)) ?: OpenUIValue.NULL

    internal fun declaredDefault(name: String): OpenUIValue = result?.stateDeclarations?.get(name) ?: OpenUIValue.NULL

    /** A mutation's arguments with the current state; null when the statement is gone. */
    internal fun mutationArgs(statementId: String): OpenUIValue? {
        val r = result ?: return null
        val m = r.mutationStatements.firstOrNull { it.statementId == statementId } ?: return null
        return r.toMutationNode(m, context(null)).args
    }

    /**
     * A typed field's default (react-ui useHydrateDefaultFieldValue): stored under [name] in [form]
     * when nothing is stored there yet; not a user edit, so nothing is reported.
     */
    internal fun writeNamedDefault(form: String?, name: String, value: OpenUIValue) {
        if (blocked || !active || value.isNull) return
        val stored = Fields.readNamed(store, form?.takeIf { it.isNotEmpty() }, name, null)
        if (stored != null && !stored.isNull) return
        transaction { if (storeNamed(form, name, value)) dirty = true }
    }

    /** react-lang setFieldValue: `{value}` under [name] in form [form] (page level when null or empty); true when the state changed. */
    private fun storeNamed(form0: String?, name: String, value: OpenUIValue): Boolean {
        val form = form0?.takeIf { it.isNotEmpty() }
        val wrapped = OpenUIObject.of("value" to value)
        if (form == null) return store.set(name, wrapped)
        val old = store.get(form) as? OpenUIObject
        val entries = ArrayList<Pair<String, OpenUIValue>>()
        var replaced = false
        if (old != null) for (k in old.keys) {
            if (k == name) { entries.add(k to wrapped); replaced = true } else entries.add(k to old[k]!!)
        }
        if (!replaced) entries.add(name to wrapped)
        return store.setField(form, name, objectValue(entries))
    }

    /**
     * A component's write of a named field (react-lang setFieldValue / useStateField without a
     * binding): a user edit, one onStateUpdate when it changed the state, also while streaming (react-lang).
     */
    internal fun writeNamedField(form: String?, name: String, value: OpenUIValue) {
        if (!active) return
        transaction { if (storeNamed(form, name, value)) stateChanged() }
    }

    /** lang-core setValue through a binding (react-lang useStateField with `$binding`). */
    internal fun writeBinding(binding: LangBinding, value: OpenUIValue) {
        val r = result ?: return
        writeState(binding.target, r.setValue(binding, value, context(null)))
    }
}
