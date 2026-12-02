// react-lang hooks/useOpenUIErrors.ts: one onError path, in lang-core's order, published only when
// the list changed; while streaming, one empty list clears what was shown. There is no render-error:
// views cannot throw and every accessor is total (README "Differences"). A library tool with no
// handler is the app's mistake, not the model's: it is reported in a call of its own, never in the
// message's list (which hosts send to the model to repair its reply).

extension OpenUISession: QueryHost {
    var provider: (any OpenUIToolProvider)? { inputs.provider }

    func queriesChanged() {
        invalidate()
    }

    /// Publishes the current errors to `onError` when they changed.
    func publishErrors(_ parsed: LangParseResult?) {
        if isStreaming {
            if lastPublished != nil {
                lastPublished = nil
                setPublishedErrors([])
                inputs.onError([])
            }
            return
        }
        var list: [OpenUIError] = []
        if let textLimitError { list.append(textLimitError) }
        if !text.isEmpty && (parsed?.meta.statementCount ?? 0) == 0 {
            list.append(OpenUIError(source: .parser, code: .parseFailed, message: "Response could not be parsed as valid openui-lang",
                                    hint: "The entire response must be valid openui-lang code starting with root = \(library.root)(...)"))
        }
        if let parsed { list.append(contentsOf: parsed.meta.errors) }
        list.append(contentsOf: evaluationErrors)
        list.append(contentsOf: limitErrors)
        list.append(contentsOf: componentLimitErrors)
        list.append(contentsOf: actionErrors)
        list.append(contentsOf: queries.snapshot.errors)
        guard list != lastPublished else { return }
        lastPublished = list
        setPublishedErrors(list)
        inputs.onError(list)
    }
}

/// The `size-limit` errors one component view reported while it rendered
/// (`OpenUIComponentContext.reportLimit`), once per component and prop.
@MainActor
final class LimitReports {
    private(set) var errors: [OpenUIError] = []

    func add(_ error: OpenUIError) {
        guard !errors.contains(where: { $0.component == error.component && $0.path == error.path }) else { return }
        errors.append(error)
    }
}

extension OpenUISession {
    /// What a view's latest render reported (replacing its earlier reports). A change is published
    /// on the next main-actor turn: a view's body must not change observed state while it runs.
    func componentReported(_ node: Node, _ errors: [OpenUIError]) {
        let old = componentReports[node.id]?.errors ?? []
        guard old != errors else { return }
        componentReports[node.id] = errors.isEmpty ? nil : ComponentReport(node: node, errors: errors)
        guard !reportPublishScheduled else { return }
        reportPublishScheduled = true
        Task { @MainActor [weak self] in
            guard let self else { return }
            self.reportPublishScheduled = false
            self.publishErrors(self.currentResult)
        }
    }

    /// Component reports of nodes still in the tree, in node order.
    var componentLimitErrors: [OpenUIError] {
        for (id, report) in componentReports where report.node?.detached ?? true { componentReports[id] = nil }
        return componentReports.keys.sorted().flatMap { componentReports[$0]?.errors ?? [] }
    }
}

/// One view's reports and its node (weak: a removed node's reports go with it).
struct ComponentReport {
    weak var node: Node?
    let errors: [OpenUIError]
}

extension OpenUISession {
    /// Library tools (`OpenUILibrary(tools:)`) the tool provider does not answer, in library
    /// order. Only checked when the provider lists its names (the handlers of `.openUITool`,
    /// `OpenUITools`); a provider asked for anything else (`.openUITools(provider)`) may answer them.
    var unansweredTools: [String] {
        guard !library.tools.isEmpty else { return [] }
        let known: Set<String>
        if let provider = inputs.provider {
            guard let listed = (provider as? any OpenUIToolNameListing)?.toolNames else { return [] }
            known = listed
        } else {
            known = []
        }
        return library.tools.map(\.name).filter { !known.contains($0) }
    }

    /// Reports the unanswered library tools through `onError`, in a call of their own (one
    /// `tool-not-found` error each), on the next main-actor turn: once for this session, and again
    /// only when the tools change and the set of unanswered ones with them. Never part of
    /// `errors` or of the message's list.
    func checkToolHandlers() {
        let missing = unansweredTools
        guard missing != reportedUnansweredTools else { return }
        reportedUnansweredTools = missing
        guard !missing.isEmpty else { return }
        let errors = missing.map { name in
            OpenUIError(source: .runtime, code: .toolNotFound,
                        message: "Tool \"\(name)\" is in the library but nothing answers it",
                        toolName: name, hint: "Add a handler for it: .openUITool(<its type>.self) { ... }")
        }
        Task { @MainActor [weak self] in self?.inputs.onError(errors) }
    }
}

/// A tool provider that knows every tool name it answers (nil: it may answer others too).
protocol OpenUIToolNameListing {
    var toolNames: Set<String>? { get }
}
