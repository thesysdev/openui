// react-lang hooks/useOpenUIState.ts as one object: the streaming parser, the state store, the
// query manager, action plans, forms and errors of one message. OpenUIView(source:) owns one; an app
// that feeds text itself (or keeps sessions in its message model) owns them and shows each with
// OpenUIView(session:). Everything runs on the main actor; no thread hop bounds anything.
import Observation

/// One message's runtime. Feed text with `append`/`finish` (or `update`), show it with
/// `OpenUIView(session:)`.
@MainActor
@Observable
public final class OpenUISession {
    // MARK: Observed by views

    /// True until `finish()` (or an update with `isStreaming: false`). Buttons and inputs are disabled.
    public private(set) var isStreaming = true
    /// The last list passed to `onError` (react-lang `useOpenUIErrors`).
    public private(set) var errors: [OpenUIError] = []
    /// Query loading and query errors (react-lang `RendererQueryState`).
    public private(set) var query = OpenUIQueryState(isLoading: false, errors: [])
    /// The root of the runtime tree, nil until a root statement renders.
    var root: Node?

    // MARK: Runtime parts

    @ObservationIgnored let library: OpenUILibrary.Storage
    @ObservationIgnored let limits: OpenUILimits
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
    /// The text accepted so far (at most `limits.messageBytes` UTF-8 bytes).
    @ObservationIgnored var text = ""
    @ObservationIgnored var pendingText = ""
    @ObservationIgnored var flushScheduled = false
    /// `$` keys of a restored state: passed to every store initialization (they win over defaults).
    @ObservationIgnored var persisted: LangObject = .empty
    @ObservationIgnored var lastDeclarations: LangObject?
    /// Moves on replace, deactivate and a provider swap; plans and fetches check it after awaiting.
    @ObservationIgnored var generation = 0
    @ObservationIgnored var isActive = true
    @ObservationIgnored var transactionDepth = 0
    @ObservationIgnored var refreshNeeded = false
    /// (result version, store version, generation) of the last query evaluation.
    @ObservationIgnored var lastQueryInputs: [Int]?
    @ObservationIgnored var evaluationErrors: [OpenUIError] = []
    @ObservationIgnored var limitErrors: [OpenUIError] = []
    /// Action plans waiting on a mutation, by press key (`OpenUIActionPlan.isRunning`).
    var runningPlans: [String: Int] = [:]
    @ObservationIgnored var actionErrors: [OpenUIError] = []
    @ObservationIgnored var textLimitError: OpenUIError?
    /// `reportLimit` errors by node id (Runtime/Errors.swift).
    @ObservationIgnored var componentReports: [Int: ComponentReport] = [:]
    @ObservationIgnored var reportPublishScheduled = false
    /// nil until something was published (react's empty error key).
    @ObservationIgnored var lastPublished: [OpenUIError]?
    /// The unanswered library tools last reported (nil: not checked yet).
    @ObservationIgnored var reportedUnansweredTools: [String]?
    /// Plan continuations waiting on a mutation (cancelled when the session goes).
    @ObservationIgnored var planTasks: [Int: Task<Void, Never>] = [:]
    @ObservationIgnored var nextPlanTask = 0

    /// Creates a session. Nothing is parsed until text arrives.
    /// - `toolProvider`: answers Query and Mutation calls (react-lang `toolProvider`).
    /// - `initialState`: a state saved from `onStateUpdate`, to restore (react-lang `initialState`).
    /// - `onAction`, `onError`, `onStateUpdate`: react-lang's callbacks, on the main actor.
    public init(library: OpenUILibrary, toolProvider: (any OpenUIToolProvider)? = nil, initialState: OpenUIState? = nil,
                limits: OpenUILimits = .default,
                onAction: @escaping @MainActor (OpenUIActionEvent) -> Void = { _ in },
                onError: @escaping @MainActor ([OpenUIError]) -> Void = { _ in },
                onStateUpdate: @escaping @MainActor (OpenUIState) -> Void = { _ in }) {
        Self.created += 1
        self.library = library.storage
        self.limits = limits
        inputs = SessionInputs(provider: toolProvider, onAction: onAction, onError: onError, onStateUpdate: onStateUpdate)
        let store = StateStore()
        values = store
        tree = NodeTree(library: library.storage, state: store)
        parser = library.storage.parser.stream()
        queries = QueryManager(host: self)
        if let initialState { restore(initialState) }
        checkToolHandlers()
    }

    /// Sessions created in this process (diagnostics: a view must not create one per redraw).
    static var created = 0

    isolated deinit {
        for task in planTasks.values { task.cancel() }
        queries.dispose()
    }

    // MARK: Text

    /// Appends streamed text. Deltas that arrive in one main-queue turn are parsed once.
    public func append(_ delta: String) {
        pendingText += delta
        guard !flushScheduled else { return }
        flushScheduled = true
        Task { @MainActor [weak self] in self?.flushText() }
    }

    /// Ends the stream: the final program renders, buttons enable, queries run.
    public func finish() {
        transaction {
            takePendingText()
            isStreaming = false
            refreshNeeded = true
        }
    }

    /// Sets the whole text so far: text that extends the previous text is appended, anything else
    /// replaces the message (`replace`).
    public func update(source: String, isStreaming streaming: Bool) {
        takePendingText()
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

    /// The message was regenerated: plans and fetches of the old text stop, cached results and form
    /// errors are dropped, and `source` is parsed afresh. State is kept (react-lang keeps the store).
    public func replace(_ source: String, isStreaming streaming: Bool = false) {
        transaction {
            pendingText = ""
            moveGeneration()
            queries.dispose()
            queries = QueryManager(host: self)
            lastQueryInputs = nil
            forms.clearAll()
            actionErrors = []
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
    public var toolProvider: (any OpenUIToolProvider)? {
        get { inputs.provider }
        set {
            inputs.provider = newValue
            checkToolHandlers()
            transaction {
                moveGeneration()
                queries.dispose()
                queries = QueryManager(host: self)
                lastQueryInputs = nil
                refreshNeeded = true
            }
        }
    }

    /// The current state (what `onStateUpdate` delivers).
    public var state: OpenUIState { OpenUIState(values.snapshot) }

    /// The root component, for tests and observers.
    public var rootNode: OpenUINodeInfo? { root.map(OpenUINodeInfo.init) }

    /// Runs failed queries again (react-lang `retryQueries`).
    public func retryQueries() {
        guard !isStreaming else { return }
        transaction { queries.invalidate(queries.failedQueryIds) }
    }

    /// The message left the screen for good: pending plans stop, fetches and timers stop. The cache
    /// is kept, so `activate()` shows it again without refetching (react-lang `dispose`).
    public func deactivate() {
        guard isActive else { return }
        isActive = false
        moveGeneration()
        queries.dispose()
    }

    /// Shows a deactivated message again: queries are evaluated again (react-lang `activate`).
    public func activate() {
        guard !isActive else { return }
        isActive = true
        queries.activate()
        transaction {
            lastQueryInputs = nil
            refreshNeeded = true
        }
    }

    // MARK: Internals shared by the runtime files

    func moveGeneration() {
        generation += 1
        for task in planTasks.values { task.cancel() }
        planTasks = [:]
        if !runningPlans.isEmpty { runningPlans = [:] }
    }

    /// A plan pressed with `key` started (`OpenUIActionPlan.isRunning`).
    func planStarted(_ key: String) { runningPlans[key, default: 0] += 1 }

    /// A plan pressed with `key` ended (all its steps ran, or it stopped).
    func planEnded(_ key: String) {
        guard let n = runningPlans[key] else { return }
        runningPlans[key] = n > 1 ? n - 1 : nil
    }

    /// Replaces the provider and callbacks without any reset (OpenUIView redraws).
    func setInputs(provider: (any OpenUIToolProvider)?, onAction: @escaping @MainActor (OpenUIActionEvent) -> Void,
                   onError: @escaping @MainActor ([OpenUIError]) -> Void,
                   onStateUpdate: @escaping @MainActor (OpenUIState) -> Void) {
        inputs.provider = provider
        inputs.onAction = onAction
        inputs.onError = onError
        inputs.onStateUpdate = onStateUpdate
        checkToolHandlers()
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

/// Query loading and errors for views (react-lang `useIsQueryLoading`, `RendererQueryState`).
public struct OpenUIQueryState: Sendable, Equatable {
    /// A query is fetching (the default content shows a spinner over dimmed content).
    public let isLoading: Bool
    /// Failed queries: their fallback values are not current data.
    public let errors: [OpenUIError]
    /// A failed query is being fetched again.
    public var isRetrying: Bool { isLoading && !errors.isEmpty }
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
