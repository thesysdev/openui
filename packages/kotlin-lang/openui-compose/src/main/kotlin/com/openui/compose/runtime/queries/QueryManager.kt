package com.openui.compose.runtime.queries

import com.openui.compose.ErrorCode
import com.openui.compose.ErrorSource
import com.openui.compose.LangContext
import com.openui.compose.LangMutationResult
import com.openui.compose.LangMutationStatus
import com.openui.compose.LangParseResult
import com.openui.compose.LangQueryNode
import com.openui.compose.LangQueryStatement
import com.openui.compose.MUTATION_IDLE
import com.openui.compose.OpenUIToolNotFoundException
import com.openui.compose.OpenUIToolProvider
import com.openui.compose.mutationResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIException

/** The longest polling interval, in seconds (about 24.8 days, the browser `setInterval` limit); a longer one polls this often. */
internal const val MAX_REFRESH_SECONDS = 2_147_483.0

/**
 * What the query manager needs from its session: the provider read at call time (react-lang's
 * stable provider ref), the coroutine scope, and a way to ask for a refresh after a change.
 */
internal interface QueryHost {
    val provider: OpenUIToolProvider?
    val scope: CoroutineScope
    /** Where mutation tool calls run: never cancelled (react-lang has no cancellation; a JS promise keeps running). */
    val mutationScope: CoroutineScope
    /** The shortest polling interval in seconds (OpenUILimits.minRefreshSeconds). */
    val minRefreshSeconds: Double
    /** The most queries that poll (OpenUILimits.pollingQueries). */
    val pollingQueries: Int
    fun queriesChanged()
}

/**
 * A port of lang-core runtime/queryManager.ts createQueryManager, with coroutines: per-query
 * entries, a cache by key, waitFor readers, loading, failures, refresh timers, mutations, and the
 * stale-response guard. Main thread only. A fetch is started after the refresh that asked for it
 * ([startPending]), so a provider that answers without suspending never re-enters a refresh; its
 * call still starts synchronously (UNDISPATCHED), as a JS async function runs until its first
 * await, so tool calls happen in the same order as in React.
 */
internal class QueryManager(private val host: QueryHost) {
    private class Entry(var toolName: String, var args: OpenUIValue, var cacheKey: String) {
        var prevCacheKey: String? = null
        var loading = false
        var refreshInterval = 0.0
        var timer: Job? = null
        var needsRefetch = false
        /** To be fetched once the queries it reads have settled. */
        var due = false
        var waiting = false
        var waitFor: List<String>? = null
        var error: OpenUIError? = null
    }

    private class CacheEntry {
        /** null = no data yet (JS undefined); a JSON null result is OpenUIValue.Null. */
        var data: OpenUIValue? = null
        var inFlight = false
        /** The tool call of the fetch in flight has started (it waits for the refresh that asked for it to end). */
        var started = false
        var failed = false
        var job: Job? = null
    }

    private class MutationEntry(var toolName: String) {
        var result: LangMutationResult = MUTATION_IDLE
        var error: OpenUIError? = null
    }

    private val queries = LinkedHashMap<String, Entry>()
    /** Queries whose cache key could not be built (arguments past the parser's string limit). */
    private val keyErrors = LinkedHashMap<String, OpenUIError>()
    /** Queries whose `refreshInterval` is not a number of seconds, 0 or more (NaN, negative): reported, they do not poll. */
    private val invalidIntervals = ArrayList<OpenUIError>()

    /** More queries ask to poll than [QueryHost.pollingQueries]: one `size-limit` error for the message. */
    private var pollingLimit: OpenUIError? = null
    private val mutations = LinkedHashMap<String, MutationEntry>()
    private val cache = HashMap<String, CacheEntry>()
    private var disposed = false
    /** No view shows the message, but its holder keeps it (a list scrolled it away): timers skip their fetches. */
    var pollingPaused = false
    /** Moves on dispose and reset: a fetch or mutation from before is stale. */
    private var epoch = 0

    private var statements: List<LangQueryStatement> = emptyList()
    private var toNode: ((LangQueryStatement) -> LangQueryNode)? = null
    private val nodes = HashMap<String, LangQueryNode>()
    private val seen = HashMap<String, HashMap<String, OpenUIValue?>>()
    private val pending = ArrayList<() -> Unit>()

    private var resultsCache: Map<String, OpenUIValue>? = null
    private var registeredCache: Set<String>? = null
    private var mutationResultsCache: Map<String, LangMutationResult>? = null

    /** Something a view or evaluation reads may have changed: the session refreshes (once per burst). */
    private fun changed() {
        resultsCache = null
        registeredCache = null
        mutationResultsCache = null
        host.queriesChanged()
    }

    // ---- What evaluation reads ----

    /** Fetched data per query (lang-core getData); a query without data reads its defaults. */
    fun results(): Map<String, OpenUIValue> {
        resultsCache?.let { return it }
        val out = HashMap<String, OpenUIValue>()
        for (sid in queries.keys) getData(sid)?.let { out[sid] = it }
        resultsCache = out
        return out
    }

    /**
     * The queries this manager holds (lang-core getResult: a query it does not hold reads undefined, not
     * its defaults; one that is not evaluated yet while the message streams, for example).
     */
    fun registered(): Set<String> {
        registeredCache?.let { return it }
        // A query whose key could not be built is held too: it reads its defaults.
        return HashSet(queries.keys).apply { addAll(keyErrors.keys) }.also { registeredCache = it }
    }

    fun mutationResults(): Map<String, LangMutationResult> {
        mutationResultsCache?.let { return it }
        val out = HashMap<String, LangMutationResult>()
        for ((sid, m) in mutations) out[sid] = m.result
        mutationResultsCache = out
        return out
    }

    /** Some query is loading, or waiting on one that is (react-lang isQueryLoading). */
    fun isLoading(): Boolean = queries.keys.any { isPending(it, HashSet()) }

    /** Query errors, then mutation errors, in statement order (lang-core snapshot __openui_errors). */
    fun errors(): List<OpenUIError> {
        val out = ArrayList<OpenUIError>()
        for (q in queries.values) q.error?.let(out::add)
        out.addAll(keyErrors.values)
        out.addAll(invalidIntervals)
        pollingLimit?.let(out::add)
        for (m in mutations.values) m.error?.let(out::add)
        return out
    }

    // ---- Evaluation ----

    /** lang-core evaluateStatements. [context] gives a live context (current state and results). */
    fun evaluateStatements(next: List<LangQueryStatement>, result: LangParseResult?, context: () -> LangContext) {
        if (disposed) return
        statements = next
        toNode = if (result == null) null else { s -> result.toQueryNode(s, context()) }
        nodes.clear()
        seen.clear()
        applyNodes(next.map(::buildNode))
        reevaluateReaders()
    }

    private fun buildNode(statement: LangQueryStatement): LangQueryNode {
        val reads = HashMap<String, OpenUIValue?>()
        for (id in statement.waitFor ?: emptyList()) reads[id] = getData(id)
        val node = toNode!!(statement)
        seen[statement.statementId] = reads
        nodes[statement.statementId] = node
        return node
    }

    private fun reevaluateReaders() {
        for (round in 0..statements.size) {
            if (disposed || toNode == null) return
            val stale = statements.filter { s -> s.waitFor?.any { id -> getData(id) !== seen[s.statementId]?.get(id) } == true }.toSet()
            if (stale.isEmpty()) return
            applyNodes(statements.map { if (it in stale) buildNode(it) else nodes[it.statementId]!! })
        }
    }

    private fun applyNodes(queryNodes: List<LangQueryNode>) {
        if (disposed) return
        val active = queryNodes.map { it.statementId }.toHashSet()
        val it = queries.entries.iterator()
        val removed = ArrayList<Entry>()
        while (it.hasNext()) {
            val (sid, q) = it.next()
            if (sid !in active) {
                q.timer?.cancel()
                it.remove()
                removed.add(q)
            }
        }
        keyErrors.keys.retainAll(active)
        for (q in removed) {
            cleanupCacheEntry(q.cacheKey)
            q.prevCacheKey?.let(::cleanupCacheEntry)
        }
        var polling = 0
        pollingLimit = null
        invalidIntervals.clear()
        for (node in queryNodes) {
            if (!node.complete) continue
            val cacheKey = try {
                node.cacheKey
            } catch (e: OpenUIException) {
                // The arguments are past the parser's string limit: reported, never fetched; the
                // query reads its defaults.
                keyErrors[node.statementId] = e.error
                continue
            }
            keyErrors.remove(node.statementId)
            val existing = queries[node.statementId]
            val q = if (existing != null) {
                if (existing.cacheKey != cacheKey) {
                    existing.prevCacheKey = existing.cacheKey
                    // A call already running for the new key counts through its cache entry (isPending).
                    existing.loading = false
                }
                existing.toolName = node.toolName
                existing.args = node.args
                existing.cacheKey = cacheKey
                existing
            } else Entry(node.toolName, node.args, cacheKey).also { queries[node.statementId] = it }
            q.waitFor = node.waitFor
            q.waiting = node.waitFor?.any { getData(it) == null } ?: false
            if (q.waiting) continue
            val entry = cache[cacheKey]
            val settled = entry != null && (entry.data != null || entry.failed)
            if (host.provider != null && !settled && entry?.inFlight != true) executeFetch(cacheKey, node.statementId)
            // 0 (or none) does not poll; NaN or a negative one does not either and is reported; the rest is
            // clamped to the floor and to MAX_REFRESH_SECONDS (the Swift renderer's limits).
            val requested = node.refreshInterval ?: 0.0
            if (requested.isNaN() || requested < 0) invalidIntervals += OpenUIError(ErrorSource.Runtime, ErrorCode.RuntimeError,
                "Query refreshInterval must be a number of seconds, 0 or more; it does not poll", node.statementId, "Query", toolName = node.toolName)
            var interval = if (requested.isNaN() || requested <= 0) 0.0
                else minOf(maxOf(requested, host.minRefreshSeconds.coerceAtLeast(0.001)), MAX_REFRESH_SECONDS)
            // Past the polling cap a query is fetched as usual but does not poll.
            if (interval > 0 && ++polling > host.pollingQueries) {
                interval = 0.0
                if (pollingLimit == null) pollingLimit = OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
                    "More than ${host.pollingQueries} queries poll (refreshInterval); the rest do not poll", node.statementId, "Query")
            }
            if (interval != q.refreshInterval) {
                q.timer?.cancel()
                q.timer = null
                if (interval > 0) q.timer = startTimer(q, interval)
                q.refreshInterval = interval
            }
        }
        runDue()
        changed()
    }

    private fun startTimer(q: Entry, seconds: Double): Job = host.scope.launch {
        while (true) {
            delay((seconds * 1000).toLong())
            if (disposed || pollingPaused || host.provider == null || q.waiting) continue
            if (cache[q.cacheKey]?.inFlight != true) {
                q.due = true
                runDue()
                changed()
            }
        }
    }

    // ---- Fetches ----

    private fun executeFetch(cacheKey: String, sid: String) {
        if (host.provider == null) return
        val q = queries[sid] ?: return
        q.due = false
        val entry = cache.getOrPut(cacheKey) { CacheEntry() }
        entry.inFlight = true
        entry.started = false
        val tool = q.toolName
        val args = q.args
        val at = epoch
        // Loading from when the call starts (lang-core executeFetch runs in an effect, after the render
        // that asked for it): the first frame of a new query shows loading false.
        pending.add {
            if (at == epoch && entry.inFlight) {
                entry.started = true
                if (q.cacheKey == cacheKey) q.loading = true
            }
            entry.job = host.scope.launch(start = CoroutineStart.UNDISPATCHED) { fetch(cacheKey, tool, args, entry, at) }
        }
    }

    /** lang-core runDue: fetches the due queries whose inputs have settled. */
    private fun runDue() {
        if (disposed) return
        for ((sid, q) in queries) {
            if (!q.due || readsBusy(q, hashSetOf(sid))) continue
            q.due = false
            // Waiting: it runs when its inputs arrive. In flight: a query with the same key started it.
            if (!q.waiting && cache[q.cacheKey]?.inFlight != true) executeFetch(q.cacheKey, sid)
        }
    }

    /** Fetching (its call may not have started yet) or due. */
    private fun isBusy(q: Entry): Boolean = q.loading || q.due || cache[q.cacheKey]?.inFlight == true

    /** A query it reads, directly or through others, is busy (lang-core readsPending). */
    private fun readsBusy(q: Entry, visited: HashSet<String>): Boolean = (q.waitFor ?: emptyList()).any { id ->
        val dep = queries[id]
        dep != null && visited.add(id) && (isBusy(dep) || readsBusy(dep, visited))
    }

    /** Some query is fetching or due (lang-core isAnyLoading). */
    fun isAnyBusy(): Boolean = queries.values.any(::isBusy)

    /** Starts the fetches the last refresh asked for, in order. */
    fun startPending() {
        if (pending.isEmpty()) return
        val starts = ArrayList(pending)
        pending.clear()
        for (s in starts) s()
        // A call that is still running now shows as loading.
        if (queries.values.any { it.loading }) changed()
    }

    private suspend fun fetch(fetchKey: String, tool: String, args: OpenUIValue, entry: CacheEntry, at: Int) {
        try {
            val provider = host.provider ?: throw IllegalStateException("[openui] toolProvider is null")
            val data = provider.call(tool, args)
            // A call whose key was dropped meanwhile (cleanupCacheEntry) only finishes; its answer is not used.
            if (at != epoch || cache[fetchKey] !== entry) return
            // Stale: no query uses this key any more (lang-core checks only the starting query; any
            // query sharing the key settles with it here).
            if (queries.values.none { it.cacheKey == fetchKey }) {
                entry.inFlight = false
                changed()
                return
            }
            entry.data = data
            entry.failed = false
            // Readers evaluated below (a query waiting on this one) see the new data.
            resultsCache = null
            for (q in queries.values) {
                if (q.cacheKey != fetchKey) continue
                q.error = null
                val prev = q.prevCacheKey
                if (prev != null && prev != fetchKey) {
                    q.prevCacheKey = null
                    cleanupCacheEntry(prev)
                }
            }
        } catch (e: Throwable) {
            // Any throw, an Error too (`TODO()`, a StackOverflowError), as the function call in Evaluator; the VM's own failures propagate.
            if (e is VirtualMachineError && e !is StackOverflowError) throw e
            // Our own fetch was cancelled (the session was deactivated, or the key went away): not a failure.
            // A handler's own cancellation (its withTimeout) leaves this coroutine active: a tool failure.
            if (e is CancellationException && !currentCoroutineContext().isActive) {
                entry.inFlight = false
                entry.started = false
                throw e
            }
            // A tool failure is reported (query/tool-error or tool-not-found), as lang-core does.
            if (at != epoch || cache[fetchKey] !== entry) return
            val failure = queryError(tool, e)
            for ((qid, q) in queries) {
                if (q.cacheKey != fetchKey) continue
                q.error = OpenUIError(ErrorSource.Query, failure.first, failure.second, qid, "Query", toolName = tool, hint = failure.third)
                entry.failed = true
            }
        }
        entry.inFlight = false
        entry.started = false
        // Every query on this key is settled; one refetch serves all that asked for one while it ran.
        for (q in queries.values) {
            if (q.cacheKey != fetchKey) continue
            q.loading = false
            if (q.needsRefetch) q.due = true
            q.needsRefetch = false
        }
        reevaluateReaders()
        runDue()
        changed()
    }

    private fun queryError(tool: String, e: Throwable): Triple<ErrorCode, String, String?> =
        if (e is OpenUIToolNotFoundException) Triple(ErrorCode.ToolNotFound, "Query tool \"$tool\" not found",
            if (e.available.isNotEmpty()) "Available tools: ${e.available.joinToString(", ")}" else null)
        else Triple(ErrorCode.ToolError, "Query \"$tool\" failed: ${handlerText(e)}", null)

    /** JavaScript `err.message`: the handler's own exception text (lang-core appends it; we never add the arguments or results). */
    private fun handlerText(e: Throwable): String = e.message ?: e.toString()

    private fun cleanupCacheEntry(cacheKey: String) {
        for (q in queries.values) if (q.cacheKey == cacheKey || q.prevCacheKey == cacheKey) return
        // A call still running is not cancelled (lang-core: the promise keeps running); its answer is discarded as stale.
        cache.remove(cacheKey)
    }

    private fun getData(sid: String): OpenUIValue? {
        val q = queries[sid] ?: return null
        val data = cache[q.cacheKey]?.data
        val prev = q.prevCacheKey
        return if (data != null || prev == null) data else cache[prev]?.data
    }

    private fun isPending(sid: String, visited: HashSet<String>): Boolean {
        val q = queries[sid] ?: return false
        if (!visited.add(sid)) return false
        return q.loading || q.due || cache[q.cacheKey]?.let { it.inFlight && it.started } == true || (q.waiting && (q.waitFor ?: emptyList()).any { isPending(it, visited) })
    }

    /** lang-core invalidate: fetch these queries (all when [ids] is empty) again. */
    fun invalidate(ids: List<String>) {
        if (disposed || host.provider == null) return
        val targets = if (ids.isNotEmpty()) ids.filter { queries.containsKey(it) } else queries.keys.toList()
        for (sid in targets) {
            val q = queries[sid] ?: continue
            if (q.waiting) continue
            if (cache[q.cacheKey]?.inFlight == true) q.needsRefetch = true else q.due = true
        }
        runDue()
        changed()
    }

    /** The statement ids of the failed queries (react-lang retryQueries). */
    fun failedQueryIds(): List<String> = queries.filter { it.value.error != null }.keys.toList()

    // ---- Mutations ----

    /** lang-core registerMutations: (statement id, tool name) in statement order. */
    fun registerMutations(nodes: List<Pair<String, String>>) {
        val active = nodes.map { it.first }.toHashSet()
        mutations.keys.retainAll(active)
        for ((sid, tool) in nodes) {
            val existing = mutations[sid]
            if (existing == null) mutations[sid] = MutationEntry(tool)
            else if (existing.toolName != tool) {
                existing.toolName = tool
                existing.result = mutationResult(LangMutationStatus.Idle)
                existing.error = null
            }
        }
        mutationResultsCache = null
    }

    /** lang-core fireMutation: true on success; false when it failed, is already running, or went stale. */
    suspend fun fireMutation(sid: String, args: OpenUIValue): Boolean {
        val provider = host.provider
        if (disposed || provider == null) return false
        val m = mutations[sid] ?: return false
        if (m.result.status == LangMutationStatus.Loading) return false
        val at = epoch
        m.result = mutationResult(LangMutationStatus.Loading)
        changed()
        var success = false
        try {
            // The call itself runs on, even when this plan stops (the view went away): a mutation is not undone by leaving.
            val call = host.mutationScope.async(start = CoroutineStart.UNDISPATCHED) { provider.call(m.toolName, args) }
            val data = call.await()
            if (disposed || at != epoch) return false
            m.result = mutationResult(LangMutationStatus.Success, data)
            m.error = null
            success = true
        } catch (e: Throwable) {
            // Any throw, an Error too (`TODO()`), is a tool failure; the VM's own failures propagate.
            if (e is VirtualMachineError && e !is StackOverflowError) throw e
            // The plan was cancelled: not a failure. A handler's own cancellation (its withTimeout) is one.
            if (e is CancellationException && !currentCoroutineContext().isActive) throw e
            // A tool failure is reported (mutation/tool-error or tool-not-found) and halts the plan.
            if (disposed || at != epoch) return false
            val msg = handlerText(e)
            m.result = mutationResult(LangMutationStatus.Error, error = OpenUIValue.of(msg))
            m.error = if (e is OpenUIToolNotFoundException) OpenUIError(ErrorSource.Mutation, ErrorCode.ToolNotFound,
                "Mutation tool \"${m.toolName}\" not found", sid, "Mutation", toolName = m.toolName,
                hint = if (e.available.isNotEmpty()) "Available tools: ${e.available.joinToString(", ")}" else null)
            else OpenUIError(ErrorSource.Mutation, ErrorCode.ToolError, "Mutation \"${m.toolName}\" failed: $msg", sid, "Mutation", toolName = m.toolName)
        }
        changed()
        return success
    }

    // ---- Lifecycle ----

    /** lang-core dispose: stops timers and fetches; keeps the cache for a re-attach. */
    fun dispose() {
        disposed = true
        epoch++
        for (q in queries.values) {
            q.timer?.cancel()
            q.timer = null
            q.refreshInterval = 0.0
            q.loading = false
            q.needsRefetch = false
            q.due = false
        }
        for (c in cache.values) {
            c.job?.cancel()
            c.inFlight = false
            c.started = false
        }
        mutations.clear()
        pending.clear()
        resultsCache = null
        mutationResultsCache = null
    }

    fun activate() {
        disposed = false
    }

    /** Drops every entry and cached result (a replaced message, a new provider). */
    fun reset() {
        epoch++
        for (q in queries.values) q.timer?.cancel()
        for (c in cache.values) c.job?.cancel()
        queries.clear()
        keyErrors.clear()
        cache.clear()
        mutations.clear()
        pending.clear()
        statements = emptyList()
        nodes.clear()
        seen.clear()
        changed()
    }
}
