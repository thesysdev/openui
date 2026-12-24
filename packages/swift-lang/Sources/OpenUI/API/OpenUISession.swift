// react-lang hooks/useOpenUIState.ts as one object: the streaming parser, the state store, the
// query manager, action plans, forms and errors of one message. Each OpenUIView owns one. Everything
// runs on the main actor.
import Observation

/// One message's runtime, owned by its `OpenUIView`. Fed with `update`.
@MainActor
@Observable
final class OpenUISession {
    // MARK: Observed by views

    /// True until an update with `isStreaming: false`. Buttons and inputs are disabled.
    private(set) var isStreaming = true
    /// The last list passed to `onError` (react-lang `useOpenUIErrors`).
    private(set) var errors: [OpenUIError] = []
    /// Query loading and query errors (react-lang `RendererQueryState`).
    private(set) var query = OpenUIQueryState(isLoading: false, errors: [], retry: {})
    /// The root of the runtime tree, nil until a root statement renders.
    var root: Node?

    // MARK: Runtime parts

    @ObservationIgnored let library: OpenUILibrary.Storage
    /// The latest provider and callbacks (react's ref idiom): replaced freely, never observed.
    @ObservationIgnored let inputs: SessionInputs
    @ObservationIgnored let values: StateStore
    @ObservationIgnored let forms = Forms()
    @ObservationIgnored let tree: NodeTree
    @ObservationIgnored var queries: QueryManager!
    @ObservationIgnored var parser: LangStream
    @ObservationIgnored var result: LangParseResult?
    /// The finished parse of the current text (`getResult(true)`), per result version.
    @ObservationIgnored var finishedResult: (version: Int, result: LangParseResult)?
    /// Moves whenever `result` is replaced.
    @ObservationIgnored var resultVersion = 0
    /// The text accepted so far (at most `OpenUILimits.messageBytes` UTF-8 bytes).
    @ObservationIgnored var text = ""
    /// `$` keys of a restored state: passed to every store initialization (they win over defaults).
    @ObservationIgnored var persisted: LangObject = .empty
    @ObservationIgnored var lastDeclarations: LangObject?
    /// Moves on deactivate and a provider swap; plans and fetches check it after awaiting.
    @ObservationIgnored var generation = 0
    @ObservationIgnored var isActive = true
    @ObservationIgnored var transactionDepth = 0
    @ObservationIgnored var refreshNeeded = false
    /// The inputs of the last query evaluation.
    @ObservationIgnored var lastQueryInputs: QueryInputs?
    /// The query evaluation waits for the next main-actor turn (react-lang's effect after render).
    @ObservationIgnored var queryEffectScheduled = false
    @ObservationIgnored var queryEffectDue = false
    @ObservationIgnored var evaluationErrors: [OpenUIError] = []
    @ObservationIgnored var limitErrors: [OpenUIError] = []
    @ObservationIgnored var textLimitError: OpenUIError?
    /// Errors component views reported, by node id (Runtime/Errors.swift).
    @ObservationIgnored var componentReports: [Int: ComponentReport] = [:]
    @ObservationIgnored var reportPublishScheduled = false
    /// nil until something was published (react's empty error key).
    @ObservationIgnored var lastPublished: [OpenUIError]?
    /// The lists `publishErrors` computed while errors are held (nil = not held; a nil entry is the
    /// streaming clear). Runtime/Errors.swift `holdErrors`.
    @ObservationIgnored var heldErrors: [[OpenUIError]?]?
    /// The held errors go out after the fetch tasks the query effect started.
    @ObservationIgnored var errorReleaseScheduled = false
    /// Plan continuations waiting on a mutation (cancelled when the session goes).
    @ObservationIgnored var planTasks: [Int: Task<Void, Never>] = [:]
    @ObservationIgnored var nextPlanTask = 0

    /// Creates a session. Nothing is parsed until text arrives.
    /// - `toolProvider`: answers Query and Mutation calls (react-lang `toolProvider`).
    /// - `initialState`: a state saved from `onStateUpdate`, to restore (react-lang `initialState`).
    /// - `onAction`, `onError`, `onStateUpdate`: react-lang's callbacks, on the main actor.
    init(library: OpenUILibrary, toolProvider: (any OpenUIToolProvider)? = nil, initialState: OpenUIState? = nil,
                onAction: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in },
                onStateUpdate: @escaping @MainActor (OpenUIState) -> Void = { _ in }) {
        self.library = library.storage
        inputs = SessionInputs(provider: toolProvider, onAction: onAction, onError: onError, onStateUpdate: onStateUpdate)
        let store = StateStore()
        values = store
        tree = NodeTree(library: library.storage, state: store)
        parser = library.storage.parser.stream()
        queries = QueryManager(host: self)
        query = OpenUIQueryState(isLoading: false, errors: [], retry: { [weak self] in self?.retryQueries() })
        if let initialState { restore(initialState) }
    }

    isolated deinit {
        for task in planTasks.values { task.cancel() }
        queries.dispose()
    }

    // MARK: Text

    /// Sets the whole text so far: text that extends the previous text is appended, anything else
    /// replaces the message (`replace`).
    func update(source: String, isStreaming streaming: Bool) {
        if source.utf8.count >= text.utf8.count, source.utf8.starts(with: text.utf8) {
            transaction {
                let delta = String(source.utf8.dropFirst(text.utf8.count)) ?? ""
                if !delta.isEmpty { accept(delta) }
                if isStreaming != streaming { isStreaming = streaming; refreshNeeded = true }
            }
        } else {
            replace(source, isStreaming: streaming)
        }
    }

    /// The message was regenerated or edited: form errors are dropped and `source` is parsed afresh.
    /// State, query results and mutation results are kept (react-lang keeps the store and the query
    /// manager): a query whose tool and args did not change is not fetched again, and statements
    /// the new text no longer has are dropped when the new text is evaluated.
    func replace(_ source: String, isStreaming streaming: Bool) {
        transaction {
            lastQueryInputs = nil
            forms.clearAll()
            textLimitError = nil
            text = ""
            parser = library.parser.stream()
            // Nothing of the old text survives, even when the new one is empty.
            result = nil
            finishedResult = nil
            resultVersion += 1
            lastDeclarations = nil
            evaluationErrors = []
            limitErrors = []
            accept(source)
            isStreaming = streaming
            refreshNeeded = true
        }
    }

    // MARK: Inputs

    /// The tool provider. Setting it drops every cached result and refetches from the new one
    /// (a swapped provider is a new data source). A new provider value given to
    /// `OpenUIView` on a redraw does not do this; only this setter does.
    var toolProvider: (any OpenUIToolProvider)? {
        get { inputs.provider }
        set {
            inputs.provider = newValue
            transaction {
                resetQueries()
                refreshNeeded = true
            }
        }
    }

    /// The current state (what `onStateUpdate` delivers).
    var state: OpenUIState { OpenUIState(values.snapshot) }

    /// Runs failed queries again (react-lang `retryQueries`); nothing while the message streams or
    /// when no query failed (react-lang's `invalidate([])` would refetch every query).
    func retryQueries() {
        let failed = queries.failedQueryIds
        guard !blocked, !failed.isEmpty else { return }
        transaction { queries.invalidate(failed) }
    }

    /// Runs every query again (react-lang `refreshQueries`); nothing while the message streams or a
    /// query is loading.
    func refreshQueries() {
        guard !blocked, !queries.isAnyPending else { return }
        transaction { queries.invalidate() }
    }

    /// The message's view is gone (its state was released, not just off screen): pending plans stop,
    /// fetches and timers stop. The cache is kept, so `activate()` shows it again without
    /// refetching (react-lang `dispose`).
    func deactivate() {
        guard isActive else { return }
        isActive = false
        moveGeneration()
        queries.dispose()
    }

    /// The view is off screen but alive (another tab, a navigation push, a lazy list): polling
    /// queries stop fetching until it is shown again; nothing else stops.
    func setPollingPaused(_ paused: Bool) { queries.pollingPaused = paused }

    /// Shows a deactivated message again: queries are evaluated again (react-lang `activate`).
    func activate() {
        guard !isActive else { return }
        isActive = true
        queries.activate()
        transaction {
            lastQueryInputs = nil
            refreshNeeded = true
        }
    }

    // MARK: Internals shared by the runtime files

    /// Stops plans and fetches and starts a fresh query manager (the cache is dropped). An off-screen
    /// view stays paused: the new manager keeps the old one's `pollingPaused`.
    private func resetQueries() {
        moveGeneration()
        let paused = queries.pollingPaused
        queries.dispose()
        queries = QueryManager(host: self)
        queries.pollingPaused = paused
        lastQueryInputs = nil
    }

    func moveGeneration() {
        generation += 1
        for task in planTasks.values { task.cancel() }
        planTasks = [:]
    }

    /// Replaces the provider and callbacks without any reset (OpenUIView redraws).
    func setInputs(provider: (any OpenUIToolProvider)?, onAction: @escaping @MainActor (OpenUIActionEvent) -> Void,
                   onError: @escaping @MainActor ([OpenUIError]) -> Void,
                   onStateUpdate: @escaping @MainActor (OpenUIState) -> Void) {
        inputs.provider = provider
        inputs.onAction = onAction
        inputs.onError = onError
        inputs.onStateUpdate = onStateUpdate
    }

    func setQueryState(_ next: OpenUIQueryState) {
        if query != next { query = next }
    }

    func setPublishedErrors(_ next: [OpenUIError]) {
        if errors != next { errors = next }
    }

    func setRoot(_ next: Node?) {
        if root !== next { root = next }
    }
}

/// The query state of one message (react-lang `useRendererQuery()`, `RendererQueryState`): whether a
/// query is loading, the failed queries (their defaults are not current data), `retry()` and `refresh`.
/// Components read it as `@Environment(\.openUIQuery)`.
public struct OpenUIQueryState: Sendable, Equatable {
    /// A query is fetching, a refetch included (the same flag as `\.openUIQueryLoading`).
    public let isLoading: Bool
    /// The failed queries.
    public let errors: [OpenUIError]
    /// A failed query is fetching again (react-lang `isRetrying`).
    public var isRetrying: Bool { !errors.isEmpty && isLoading }
    /// Runs every query again, unless one is still loading; nil without a Query (react-lang `refresh`).
    public let refresh: (@MainActor @Sendable () -> Void)?
    let onRetry: @MainActor @Sendable () -> Void

    init(isLoading: Bool, errors: [OpenUIError], retry: @escaping @MainActor @Sendable () -> Void,
         refresh: (@MainActor @Sendable () -> Void)? = nil) {
        self.isLoading = isLoading; self.errors = errors; onRetry = retry; self.refresh = refresh
    }

    /// Fetches the failed queries again (react-lang `retry`); nothing while the message streams.
    @MainActor public func retry() { onRetry() }

    public static func == (a: OpenUIQueryState, b: OpenUIQueryState) -> Bool {
        a.isLoading == b.isLoading && a.errors == b.errors && (a.refresh == nil) == (b.refresh == nil)
    }
}

/// The latest provider and callbacks, read at call time.
@MainActor
final class SessionInputs {
    var provider: (any OpenUIToolProvider)?
    var onAction: @MainActor (OpenUIActionEvent) -> Void
    var onError: @MainActor ([OpenUIError]) -> Void
    var onStateUpdate: @MainActor (OpenUIState) -> Void

    init(provider: (any OpenUIToolProvider)?, onAction: @escaping @MainActor (OpenUIActionEvent) -> Void,
         onError: @escaping @MainActor ([OpenUIError]) -> Void, onStateUpdate: @escaping @MainActor (OpenUIState) -> Void) {
        self.provider = provider; self.onAction = onAction; self.onError = onError; self.onStateUpdate = onStateUpdate
    }
}

/// What a query evaluation depends on: the parse result's version, the store's version and the
/// session's generation.
struct QueryInputs: Equatable {
    let result: Int
    let store: Int
    let generation: Int
}
