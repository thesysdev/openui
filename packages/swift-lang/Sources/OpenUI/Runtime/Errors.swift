// react-lang hooks/useOpenUIErrors.ts: one onError path, in lang-core's order, published only when
// the list changed; while streaming, one empty list clears what was shown. There is no render-error:
// views cannot throw and every accessor is total (README "Differences"). With a tool handler or
// provider attached, a tool nothing answers is reported as `tool-not-found` in the list; with none
// attached, queries keep their defaults and nothing is reported (react-lang without a toolProvider).

extension OpenUISession: QueryHost {
    var provider: (any OpenUIToolProvider)? { inputs.provider }

    func queriesChanged() {
        invalidate()
    }

    /// Publishes the current errors to `onError` when they changed (held while the query effect is
    /// due: `holdErrors`).
    func publishErrors(_ parsed: LangParseResult?) {
        let next = isStreaming ? nil : errorList(parsed)
        if heldErrors != nil {
            heldErrors?.append(next)
            return
        }
        send(next)
    }

    /// react-lang runs its query effect before its onError effect, in the same commit: the fetches
    /// that effect starts call the provider (and a result already there is recorded) before the
    /// render's errors reach onError. A refresh of a program with queries holds the errors; the
    /// end of the refresh releases them unless a query effect is due (Session+Refresh.swift).
    func holdErrors() {
        if heldErrors == nil { heldErrors = [] }
    }

    /// Sends the held lists in order (each only when it changed), then nothing is held.
    func releaseErrors() {
        guard let held = heldErrors else { return }
        heldErrors = nil
        for next in held { send(next) }
    }

    /// nil: the message streams (one empty list clears what was shown).
    private func send(_ next: [OpenUIError]?) {
        guard let list = next else {
            if lastPublished != nil {
                lastPublished = nil
                setPublishedErrors([])
                inputs.onError([])
            }
            return
        }
        guard list != lastPublished else { return }
        lastPublished = list
        setPublishedErrors(list)
        inputs.onError(list)
    }

    private func errorList(_ parsed: LangParseResult?) -> [OpenUIError] {
        var list: [OpenUIError] = []
        if let textLimitError { list.append(textLimitError) }
        if !text.isEmpty && (parsed?.meta.statementCount ?? 0) == 0 {
            list.append(OpenUIError(source: .parser, code: .parseFailed, message: "Response could not be parsed as valid openui-lang",
                                    hint: "The entire response must be valid openui-lang code starting with root = \(library.root)(...)"))
        }
        if let parsed { list.append(contentsOf: parsed.meta.errors) }
        list.append(contentsOf: evaluationErrors)
        list.append(contentsOf: limitErrors)
        list.append(contentsOf: componentReportErrors)
        list.append(contentsOf: queries.snapshot.errors)
        return list
    }
}

/// The errors one component view reported while it rendered (the Int rounding warning), once per
/// component and prop.
@MainActor
final class ComponentReports {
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
    var componentReportErrors: [OpenUIError] {
        for (id, report) in componentReports where report.node?.detached ?? true { componentReports[id] = nil }
        return componentReports.keys.sorted().flatMap { componentReports[$0]?.errors ?? [] }
    }
}

/// One view's reports and its node (weak: a removed node's reports go with it).
struct ComponentReport {
    weak var node: Node?
    let errors: [OpenUIError]
}
