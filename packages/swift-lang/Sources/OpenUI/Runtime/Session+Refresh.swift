// The one refresh path (react-lang useOpenUIState's memo and effect chain, run in order): every
// trigger (text, a user edit, an action, a query result) runs in a transaction, and the outermost
// transaction ends with one refresh:
//   parse -> initialize the store -> evaluate the root -> reconcile the tree -> queries -> errors.
import os

extension OpenUISession {
    /// Runs `body`; the outermost call refreshes once at the end if anything asked for it.
    func transaction(_ body: () -> Void) {
        transactionDepth += 1
        body()
        if transactionDepth == 1 && refreshNeeded {
            // Notifications raised while refreshing (a fetch starting) are covered by this refresh.
            refresh()
            refreshNeeded = false
        }
        transactionDepth -= 1
    }

    /// Something the view depends on changed (state, query results, mutation status).
    func invalidate() {
        transaction { refreshNeeded = true }
    }

    // MARK: Text

    /// Appends text to the parse, up to `OpenUILimits.messageBytes`.
    func accept(_ delta: String) {
        var delta = delta
        let room = max(0, OpenUILimits.messageBytes - text.utf8.count)
        if delta.utf8.count > room {
            // Cut at a character boundary that fits.
            var cut = delta.startIndex
            var used = 0
            for i in delta.indices {
                let n = delta[i].utf8.count
                if used + n > room { break }
                used += n
                cut = delta.index(after: i)
            }
            delta = String(delta[..<cut])
            if textLimitError == nil {
                refreshNeeded = true
                textLimitError = OpenUIError(source: .parser, code: .sizeLimit,
                                             message: "The message is longer than \(OpenUILimits.messageBytes) bytes; the rest is not shown",
                                             hint: "Ask for a shorter response")
            }
        }
        guard !delta.isEmpty else { return }
        text += delta
        result = parser.push(LangText(delta))
        resultVersion += 1
        refreshNeeded = true
    }

    // MARK: Refresh

    /// lang-core stream `getResult(!isStreaming)` for the current text: what the tree shows, and
    /// what presses, edits and bindings evaluate against.
    var currentResult: LangParseResult? {
        guard result != nil else { return nil }
        if isStreaming { return result }
        if let f = finishedResult, f.version == resultVersion { return f.result }
        let r = parser.finish()
        finishedResult = (resultVersion, r)
        return r
    }

    /// Whether queries and mutations wait (react-lang `blocked`).
    var blocked: Bool { isStreaming }

    /// Called only by the outermost transaction, which clears `refreshNeeded` afterwards.
    func refresh() {
        let parsed = currentResult
        // react-lang runs its query effect before its onError effect (Runtime/Errors.swift holdErrors).
        if let parsed, !blocked, isActive, !queryEffectDue, !parsed.queryStatements.isEmpty { holdErrors() }
        if let parsed, !isStreaming, declarationsChanged(parsed.stateDeclarations) {
            // react-lang initializes the store in an effect after the render: that render (state
            // not yet declared) is evaluated and its errors published first, so a function that
            // reads `$n` runs, and reports, once the store holds `$n` (`[]`, then the error).
            evaluateTree(parsed)
            let before = values.version
            initializeStore(parsed.stateDeclarations)
            if values.version != before { publishErrors(parsed) }
        } else if let parsed {
            initializeStore(parsed.stateDeclarations)
        }
        evaluateTree(parsed)
        let queriesDue = queryEffectDue
        queryEffectDue = false
        let fetchesBefore = queries.nextFetch
        if parsed != nil, !blocked, isActive, currentQueryInputs != lastQueryInputs, !queriesDue {
            // react-lang evaluates queries in an effect, after the render: the tree is drawn first
            // (not loading), then the fetch starts (loading) on the next main-actor turn.
            scheduleQueryEffect()
        } else if let parsed, !blocked, isActive {
            // Queries read live state and results; a synchronous change re-evaluates the tree,
            // bounded by the statement count (lang-core reevaluateReaders' bound).
            for _ in 0...parsed.queryStatements.count {
                let before = queries.snapshot
                runQueries(parsed)
                if queries.snapshot == before { break }
                evaluateTree(parsed)
            }
        }
        var refresh: (@MainActor @Sendable () -> Void)?
        if parsed?.queryStatements.isEmpty == false { refresh = { [weak self] in self?.refreshQueries() } }
        setQueryState(OpenUIQueryState(isLoading: queries.isAnyPending,
                                       errors: queries.snapshot.errors.filter { $0.source == .query },
                                       retry: query.onRetry,
                                       refresh: refresh))
        publishErrors(parsed)
        // Held errors wait for a query effect that is due; after it, for the fetch tasks it started
        // (main-actor tasks run in order): a provider is called, and an answer it has at once is
        // recorded, before onError, as react-lang calls the tool inside its query effect.
        if heldErrors != nil && !queryEffectScheduled && !errorReleaseScheduled {
            if queriesDue && queries.nextFetch != fetchesBefore {
                errorReleaseScheduled = true
                Task { @MainActor [weak self] in
                    self?.errorReleaseScheduled = false
                    self?.releaseErrors()
                }
            } else {
                releaseErrors()
            }
        }
    }

    /// Runs the query evaluation on the next main-actor turn (react-lang's query effect).
    private func scheduleQueryEffect() {
        guard !queryEffectScheduled else { return }
        queryEffectScheduled = true
        Task { @MainActor [weak self] in
            guard let self else { return }
            self.queryEffectScheduled = false
            self.transaction {
                self.queryEffectDue = true
                self.refreshNeeded = true
            }
        }
    }

    private func declarationsChanged(_ declarations: LangObject) -> Bool {
        guard let last = lastDeclarations else { return true }
        return !(last === declarations || last == declarations)
    }

    private func initializeStore(_ declarations: LangObject) {
        guard declarationsChanged(declarations) else { return }
        lastDeclarations = declarations
        values.initialize(defaults: declarations, persisted: persisted)
    }

    /// Evaluates the root against the current state and results, and reconciles the tree.
    private func evaluateTree(_ parsed: LangParseResult?) {
        guard let parsed else {
            tree.clear()
            setRoot(nil)
            return
        }
        let sink = ErrorSink()
        let element = parsed.evaluateRoot(evaluationContext(sink))
        evaluationErrors = sink.errors
        let pass = LimitPass()
        let node = tree.reconcile(element, pass: pass)
        limitErrors = pass.errors
        setRoot(node)
    }

    /// What the query evaluation depends on now.
    private var currentQueryInputs: QueryInputs {
        QueryInputs(result: resultVersion, store: values.version, generation: generation)
    }

    /// Evaluates query statements when their inputs changed (react-lang's query effect deps: the
    /// statements, the store snapshot, the manager) and registers mutations.
    private func runQueries(_ parsed: LangParseResult) {
        let inputs = currentQueryInputs
        guard inputs != lastQueryInputs else { return }
        let statementsChanged = lastQueryInputs.map { $0.result != inputs.result || $0.generation != inputs.generation } ?? true
        lastQueryInputs = inputs
        if statementsChanged {
            let ctx = evaluationContext(ErrorSink())
            queries.registerMutations(parsed.mutationStatements.map { m in
                (m.statementId, parsed.toMutationNode(m, ctx).toolName)
            })
        }
        // Errors met while evaluating query args are the expression errors the tree reports.
        queries.evaluateStatements(parsed.queryStatements) { [unowned self] info in
            parsed.toQueryNode(info, self.evaluationContext(ErrorSink()))
        }
    }

    /// The evaluation context of this moment (react-lang `evaluationContext`): unwrapped state,
    /// query results and mutation results. A query the manager has not taken yet (the message is
    /// streaming, or its fetch has not been started) reads null, not its defaults (react-lang
    /// `queryManager.getResult` is undefined for it).
    func evaluationContext(_ sink: ErrorSink) -> LangContext {
        var results = queries.snapshot.results
        for q in currentResult?.queryStatements ?? [] where results[q.statementId] == nil { results[q.statementId] = .null }
        return LangContext(state: values.evaluationState, queryResults: results,
                           mutationResults: queries.mutationResults, reportError: { sink.append($0) })
    }

    // MARK: Restore

    /// A new `initialState` given to OpenUIView (react-lang re-initializes the store with it).
    func restoreState(_ initial: OpenUIState) {
        transaction {
            restore(initial)
            refreshNeeded = true
        }
    }

    /// react-lang initialState: `$` keys are bindings (they win over declared defaults, now and on
    /// every later parse), the other keys are form state, written as they are. No onStateUpdate.
    func restore(_ initial: OpenUIState) {
        var bindings: [(String, OpenUIValue)] = []
        for (key, value) in initial.object.entries {
            if key.hasPrefix("$") { bindings.append((key, value)) } else { values.set(key, value) }
        }
        persisted = LangObject(bindings)
        lastDeclarations = nil
        values.initialize(defaults: .empty, persisted: persisted)
    }
}

/// Collects the diagnostics of one evaluation (the parser reports through a `@Sendable` sink).
final class ErrorSink: Sendable {
    private let lock = OSAllocatedUnfairLock<[OpenUIError]>(initialState: [])
    func append(_ error: OpenUIError) { lock.withLock { $0.append(error) } }
    var errors: [OpenUIError] { lock.withLock { $0 } }
}
