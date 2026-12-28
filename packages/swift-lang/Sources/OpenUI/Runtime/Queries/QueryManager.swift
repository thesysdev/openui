// lang-core runtime/queryManager.ts `createQueryManager`, ported function by function onto Swift
// tasks: evaluateStatements, reevaluateReaders, applyNodes, executeFetch (with the stale-response
// guard), getData, getResult, isPending, invalidate, registerMutations, fireMutation, dispose.
// Difference: a swapped provider gets a fresh manager (the cache is dropped).

/// What the query manager needs from its session.
@MainActor
protocol QueryHost: AnyObject {
    /// The provider to call now (the latest one the app passed).
    var provider: (any OpenUIToolProvider)? { get }
    /// The query snapshot changed (lang-core `notify`).
    func queriesChanged()
}

/// What views and evaluation read (lang-core `QuerySnapshot`).
struct QuerySnapshot: Equatable {
    /// `getResult` per query statement.
    var results: [String: OpenUIValue] = [:]
    /// `{status, data, error}` per mutation statement.
    var mutations: [String: OpenUIValue] = [:]
    /// Pending queries (`__openui_loading`).
    var loading: [String] = []
    /// Query errors then mutation errors, in statement order (`__openui_errors`).
    var errors: [OpenUIError] = []
}

@MainActor
final class QueryManager {
    private struct QueryEntry {
        var toolName: String
        var args: OpenUIValue
        var defaults: OpenUIValue
        var cacheKey: String
        var prevCacheKey: String?
        var loading = false
        var refreshInterval = 0.0
        var timer: Task<Void, Never>?
        var needsRefetch = false
        /// To be fetched once the queries it reads have settled.
        var due = false
        var waiting = false
        var waitFor: [String]?
        var error: OpenUIError?
    }

    private struct CacheEntry {
        /// nil = no data yet (a null result is `.null`).
        var data: OpenUIValue?
        /// The fetch in flight for this key, if any.
        var inFlight: Int?
        var failed = false
        /// The fetch whose outcome is stored: an older fetch that settles later is dropped.
        var settled = 0
    }

    private struct MutationEntry {
        var toolName: String
        var result: LangMutationResult
        var error: OpenUIError?
    }

    private weak var host: (any QueryHost)?
    private var queries: [String: QueryEntry] = [:]
    private var queryOrder: [String] = []
    private var mutations: [String: MutationEntry] = [:]
    private var mutationOrder: [String] = []
    private var cache: [String: CacheEntry] = [:]
    private var fetches: [Int: Task<Void, Never>] = [:]
    /// Counts the fetches started so far.
    private(set) var nextFetch = 0
    private var disposed = false
    /// The message's view is off screen (still alive): polling timers skip their fetches.
    var pollingPaused = false
    /// Moved by `dispose`: results of calls started before it are ignored.
    private var generation = 0
    private(set) var snapshot = QuerySnapshot()

    private var statements: [LangQueryInfo] = []
    private var toNode: ((LangQueryInfo) -> LangQueryNode)?
    private var nodes: [String: LangQueryNode] = [:]
    /// Per reader: the results it read when its node was built.
    private var seen: [String: [String: OpenUIValue?]] = [:]

    init(host: any QueryHost) { self.host = host }

    /// The shortest refresh interval a program may ask for, in seconds.
    static let minimumRefresh = 1.0
    /// The longest, in seconds (about 24.8 days, the browser `setInterval` limit); a longer one polls this often.
    static let maximumRefresh = 2_147_483.0

    /// The polling interval for a written `refreshInterval` (0: no polling), and whether it was
    /// invalid (not a number, or negative). Clamped to `minimumRefresh...maximumRefresh`.
    static func pollInterval(_ written: Double?) -> (seconds: Double, invalid: Bool) {
        guard let written, written != 0 else { return (0, false) }
        guard !written.isNaN, written > 0 else { return (0, true) }
        return (min(max(written, minimumRefresh), maximumRefresh), false)
    }
    /// Queries of one message that poll, in statement order; later ones are fetched without polling (native limit).
    static let maxPollingQueries = 20
    /// More queries ask to poll than `maxPollingQueries`: one `size-limit` error naming the first one over.
    private var pollingLimit: OpenUIError?
    /// Queries whose `refreshInterval` is not a number of seconds, 0 or more.
    private var invalidIntervals: [OpenUIError] = []

    // MARK: Snapshot

    /// Mutation results as the evaluator reads them.
    var mutationResults: [String: LangMutationResult] {
        mutations.mapValues(\.result)
    }

    var isAnyPending: Bool { !snapshot.loading.isEmpty }

    @discardableResult
    private func rebuildSnapshot() -> Bool {
        var out = QuerySnapshot()
        for sid in queryOrder {
            guard let q = queries[sid] else { continue }
            out.results[sid] = getResult(sid)
            if isPending(sid) { out.loading.append(sid) }
            if let e = q.error { out.errors.append(e) }
        }
        out.errors += invalidIntervals
        if let pollingLimit { out.errors.append(pollingLimit) }
        for sid in mutationOrder {
            guard let m = mutations[sid] else { continue }
            out.mutations[sid] = m.result.value
            if let e = m.error { out.errors.append(e) }
        }
        guard out != snapshot else { return false }
        snapshot = out
        return true
    }

    private func notify() {
        guard !disposed else { return }
        host?.queriesChanged()
    }

    // MARK: Fetch

    private func executeFetch(_ cacheKey: String, _ sid: String) {
        guard let host, let provider = host.provider, let q = queries[sid] else { return }
        let toolName = q.toolName
        let args = q.args.isNull ? OpenUIValue.object([:]) : q.args
        nextFetch += 1
        let token = nextFetch
        cache[cacheKey, default: CacheEntry()].inFlight = token
        queries[sid]?.loading = true
        queries[sid]?.due = false
        rebuildSnapshot()
        notify()
        let generation = self.generation
        fetches[token] = Task { @MainActor [weak self] in
            let outcome: Result<OpenUIValue, any Error>
            do { outcome = .success(try await provider.callFromMainActor(toolName, arguments: args)) } catch { outcome = .failure(error) }
            self?.finishFetch(outcome, cacheKey: cacheKey, sid: sid, toolName: toolName, token: token, generation: generation)
        }
    }

    private func finishFetch(_ outcome: Result<OpenUIValue, any Error>, cacheKey: String, sid: String, toolName: String,
                             token: Int, generation: Int) {
        fetches[token] = nil
        if cache[cacheKey]?.inFlight == token { cache[cacheKey]?.inFlight = nil }
        guard !disposed, generation == self.generation else { return }
        // A newer fetch for this key already settled (args a -> b -> a with a slow first call):
        // this older outcome is dropped (lang-core writes it to the cache entry it started with,
        // which a key change has replaced).
        let stale = token < cache[cacheKey]?.settled ?? 0
        if !stale, cache[cacheKey] != nil { cache[cacheKey]?.settled = token }
        switch stale ? nil : outcome {
        case nil: break
        case .success(let data)?:
            // Stale-response guard: dropped once the query that started it uses another key.
            if queries[sid]?.cacheKey == cacheKey {
                cache[cacheKey, default: CacheEntry()].data = data
                cache[cacheKey]?.failed = false
                // Every query on this key shared the failure; the answer is theirs too.
                for id in queryOrder where queries[id]?.cacheKey == cacheKey { queries[id]?.error = nil }
                if let prev = queries[sid]?.prevCacheKey, prev != cacheKey {
                    queries[sid]?.prevCacheKey = nil
                    cleanupCacheEntry(prev)
                }
            }
        case .failure(let error)?:
            for id in queryOrder where queries[id]?.cacheKey == cacheKey {
                queries[id]?.error = QueryErrors.failure(error, of: .query, toolName: toolName, statementId: id)
                cache[cacheKey]?.failed = true
            }
        }
        // Still loading while a newer fetch for this key is in flight.
        let users = queryOrder.filter { queries[$0]?.cacheKey == cacheKey && cache[cacheKey]?.inFlight == nil }
        for id in users {
            queries[id]?.loading = false
            if queries[id]?.needsRefetch == true { queries[id]?.due = true }
            queries[id]?.needsRefetch = false
        }
        if rebuildSnapshot() { notify() }
        reevaluateReaders()
        runDue()
    }

    /// lang-core `runDue`: fetches the due queries whose inputs have settled.
    private func runDue() {
        guard !disposed else { return }
        for sid in queryOrder {
            guard let q = queries[sid], q.due, !readsPending(sid) else { continue }
            queries[sid]?.due = false
            // Waiting: it runs when its inputs arrive. In flight: a query with the same key started it.
            if !q.waiting && cache[q.cacheKey]?.inFlight == nil { executeFetch(q.cacheKey, sid) }
        }
        if rebuildSnapshot() { notify() }
    }

    /// A query it reads, directly or through others, is loading or due.
    private func readsPending(_ sid: String) -> Bool {
        var visited: Set<String> = [sid]
        func pending(_ id: String) -> Bool {
            (queries[id]?.waitFor ?? []).contains { dep in
                guard visited.insert(dep).inserted, let q = queries[dep] else { return false }
                return q.loading || q.due || pending(dep)
            }
        }
        return pending(sid)
    }

    private func cleanupCacheEntry(_ cacheKey: String) {
        for q in queries.values where q.cacheKey == cacheKey || q.prevCacheKey == cacheKey { return }
        cache[cacheKey] = nil
    }

    // MARK: Evaluation

    private func buildNode(_ statement: LangQueryInfo) -> LangQueryNode {
        var reads: [String: OpenUIValue?] = [:]
        for id in statement.waitFor ?? [] { reads[id] = getData(id) }
        let node = toNode!(statement)
        seen[statement.statementId] = reads
        nodes[statement.statementId] = node
        return node
    }

    /// lang-core `evaluateStatements`. `toNode` evaluates a statement against live state and results.
    func evaluateStatements(_ next: [LangQueryInfo], toNode: @escaping (LangQueryInfo) -> LangQueryNode) {
        guard !disposed else { return }
        statements = next
        self.toNode = toNode
        nodes = [:]
        seen = [:]
        applyNodes(next.map(buildNode))
        reevaluateReaders()
    }

    /// Re-evaluates readers whose waited-on result changed; each round follows one link, and the
    /// bound stops cycles.
    private func reevaluateReaders() {
        for _ in 0...statements.count {
            guard !disposed, toNode != nil else { return }
            let stale = statements.filter { s in
                (s.waitFor ?? []).contains { id in getData(id) != (seen[s.statementId]?[id] ?? nil) }
            }
            if stale.isEmpty { return }
            let ids = Set(stale.map(\.statementId))
            applyNodes(statements.map { ids.contains($0.statementId) ? buildNode($0) : nodes[$0.statementId]! })
        }
    }

    private func applyNodes(_ queryNodes: [LangQueryNode]) {
        guard !disposed else { return }
        let active = Set(queryNodes.map(\.statementId))
        for sid in queryOrder where !active.contains(sid) {
            guard let q = queries.removeValue(forKey: sid) else { continue }
            q.timer?.cancel()
            cleanupCacheEntry(q.cacheKey)
            if let prev = q.prevCacheKey { cleanupCacheEntry(prev) }
        }
        queryOrder.removeAll { !active.contains($0) }

        var polling = 0
        pollingLimit = nil
        invalidIntervals = []
        for node in queryNodes where node.complete {
            let sid = node.statementId
            let cacheKey = node.cacheKey
            if var existing = queries[sid] {
                if existing.cacheKey != cacheKey {
                    existing.prevCacheKey = existing.cacheKey
                    existing.loading = cache[cacheKey]?.inFlight != nil
                }
                existing.toolName = node.toolName
                existing.args = node.args
                existing.defaults = node.defaults
                existing.cacheKey = cacheKey
                queries[sid] = existing
            } else {
                queries[sid] = QueryEntry(toolName: node.toolName, args: node.args, defaults: node.defaults, cacheKey: cacheKey)
                queryOrder.append(sid)
            }
            queries[sid]?.waitFor = node.waitFor
            let waiting = node.waitFor?.contains { getData($0) == nil } ?? false
            queries[sid]?.waiting = waiting
            if waiting { continue }

            let entry = cache[cacheKey]
            let settled = entry.map { $0.data != nil || $0.failed } ?? false
            if host?.provider != nil && !settled && entry?.inFlight == nil {
                executeFetch(cacheKey, sid)
            }

            // The model chooses the interval, clamped to `minimumRefresh...maximumRefresh` seconds.
            let poll = Self.pollInterval(node.refreshInterval)
            if poll.invalid {
                invalidIntervals.append(OpenUIError(source: .runtime, code: .runtimeError,
                                                    message: "Query refreshInterval must be a number of seconds, 0 or more; it does not poll",
                                                    statementId: sid, component: "Query", toolName: node.toolName))
            }
            var interval = poll.seconds
            // Past the polling cap a query is fetched as usual but does not poll.
            if interval > 0 {
                polling += 1
                if polling > Self.maxPollingQueries {
                    interval = 0
                    if pollingLimit == nil {
                        pollingLimit = OpenUIError(source: .runtime, code: .sizeLimit,
                                                   message: "More than \(Self.maxPollingQueries) queries poll (refreshInterval); the rest do not poll",
                                                   statementId: sid, component: "Query")
                    }
                }
            }
            if interval != queries[sid]?.refreshInterval {
                queries[sid]?.timer?.cancel()
                queries[sid]?.timer = interval > 0 ? refreshTimer(sid, seconds: interval) : nil
                queries[sid]?.refreshInterval = interval
            }
        }
        runDue()
    }

    private func refreshTimer(_ sid: String, seconds: Double) -> Task<Void, Never> {
        Task { @MainActor [weak self] in
            while !Task.isCancelled {
                // Throws only when cancelled; the loop condition stops it.
                try? await Task.sleep(for: .seconds(seconds))
                guard let self else { return }
                guard !Task.isCancelled, !self.disposed, !self.pollingPaused, self.host?.provider != nil,
                      let q = self.queries[sid], !q.waiting else { continue }
                guard self.cache[q.cacheKey]?.inFlight == nil else { continue }
                self.queries[sid]?.due = true
                self.runDue()
            }
        }
    }

    // MARK: Accessors

    /// Fetched result, or the previous one while refetching; nil before the first.
    private func getData(_ sid: String) -> OpenUIValue? {
        guard let q = queries[sid] else { return nil }
        if let data = cache[q.cacheKey]?.data { return data }
        return q.prevCacheKey.flatMap { cache[$0]?.data }
    }

    /// Loading, or waiting on a pending query.
    private func isPending(_ sid: String, _ visited: inout Set<String>) -> Bool {
        guard let q = queries[sid], visited.insert(sid).inserted else { return false }
        if q.loading || q.due { return true }
        guard q.waiting else { return false }
        for dep in q.waitFor ?? [] where isPending(dep, &visited) { return true }
        return false
    }

    private func isPending(_ sid: String) -> Bool {
        var visited = Set<String>()
        return isPending(sid, &visited)
    }

    private func getResult(_ sid: String) -> OpenUIValue {
        guard let q = queries[sid] else { return .null }
        return getData(sid) ?? q.defaults
    }

    /// lang-core `invalidate`: refetch these queries (all when empty).
    func invalidate(_ ids: [String] = []) {
        guard !disposed, host?.provider != nil else { return }
        let targets = ids.isEmpty ? queryOrder : ids.filter { queries[$0] != nil }
        for sid in targets {
            guard let q = queries[sid], !q.waiting else { continue }
            if cache[q.cacheKey]?.inFlight != nil {
                queries[sid]?.needsRefetch = true
            } else {
                queries[sid]?.due = true
            }
        }
        runDue()
    }

    /// The query statements that failed (for retry).
    var failedQueryIds: [String] {
        queryOrder.filter { queries[$0]?.error != nil }
    }

    // MARK: Mutations

    /// lang-core `registerMutations`: (statement id, tool name) per Mutation statement.
    func registerMutations(_ nodes: [(String, String)]) {
        let active = Set(nodes.map(\.0))
        for sid in mutationOrder where !active.contains(sid) { mutations[sid] = nil }
        mutationOrder.removeAll { !active.contains($0) }
        for (sid, toolName) in nodes {
            if var existing = mutations[sid] {
                if existing.toolName != toolName {
                    existing.toolName = toolName
                    existing.result = LangMutationResult(status: .idle)
                    existing.error = nil
                    mutations[sid] = existing
                }
            } else {
                mutations[sid] = MutationEntry(toolName: toolName, result: .idle)
                mutationOrder.append(sid)
            }
        }
        if rebuildSnapshot() { notify() }
    }

    /// lang-core `fireMutation`: false when it cannot run, failed, or the session moved on.
    func fireMutation(_ sid: String, args: OpenUIValue) async -> Bool {
        guard !disposed, let provider = host?.provider, let m = mutations[sid] else { return false }
        let generation = self.generation
        if m.result.status == .loading { return false } // no double submit
        mutations[sid]?.result = LangMutationResult(status: .loading)
        rebuildSnapshot()
        notify()
        let toolName = m.toolName
        let outcome: Result<OpenUIValue, any Error>
        // A mutation runs to the end once it started (a JavaScript promise is never cancelled): its
        // own task, so the plan's task being cancelled (the message went away) does not reach it.
        let call = Task { @MainActor in try await provider.callFromMainActor(toolName, arguments: args) }
        do { outcome = .success(try await call.value) } catch { outcome = .failure(error) }
        guard !disposed, generation == self.generation else { return false }
        var success = false
        switch outcome {
        case .success(let data):
            mutations[sid]?.result = LangMutationResult(status: .success, data: data)
            mutations[sid]?.error = nil
            success = true
        case .failure(let error):
            mutations[sid]?.result = LangMutationResult(status: .error, error: .string(QueryErrors.message(error)))
            mutations[sid]?.error = QueryErrors.failure(error, of: .mutation, toolName: toolName, statementId: sid)
        }
        rebuildSnapshot()
        notify()
        return success
    }

    // MARK: Lifecycle

    /// lang-core `dispose`: stops timers and drops in-flight work; keeps the cache.
    func dispose() {
        disposed = true
        generation += 1
        for sid in queryOrder {
            queries[sid]?.timer?.cancel()
            queries[sid]?.timer = nil
            queries[sid]?.refreshInterval = 0
            queries[sid]?.loading = false
            queries[sid]?.needsRefetch = false
            queries[sid]?.due = false
        }
        for task in fetches.values { task.cancel() }
        fetches = [:]
        // A cancelled fetch may never settle (a held call): nothing is in flight for activate().
        for key in Array(cache.keys) { cache[key]?.inFlight = nil }
        toNode = nil
        mutations = [:]
        mutationOrder = []
        rebuildSnapshot()
    }

    /// lang-core `activate`.
    func activate() { disposed = false }
}
