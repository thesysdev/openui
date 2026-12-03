// react-lang hooks/useOpenUIState.ts `triggerAction` and `getFormPayload`, and react-ui Button's
// validate-before-acting rule. A plan runs synchronously up to its first mutation (as a JavaScript
// async function runs up to its first await); the rest runs after the mutation settles, unless the
// message was replaced, deactivated or got a new provider meanwhile (the session generation).
import Foundation

extension OpenUISession {
    /// A press of a control (react-lang `triggerAction(label, formName, action)`). `form`: the form
    /// the press is made in (validated when `validatesForm`, and its name and state sent). `itemParams`:
    /// with no action, the params of the continue event (react-ui `withItemContext` with no action).
    func press(_ node: Node, label: String, action: OpenUIActionPlanValue?, validatesForm: Bool, form: FormScope?,
               itemParams: OpenUIValue? = nil) {
        // Controls are disabled while streaming (react-ui), but a press that still comes (a custom
        // control, a script) runs, as react-lang `triggerAction` does.
        guard !node.detached, currentResult != nil else { return }
        if validatesForm, let form, !validateForm(form) { return }
        let formName = formName(form)
        transaction {
            guard let action else {
                emit(.continueConversation(message: label, context: itemParams?[key: "context"],
                                           context(label, formName, itemParams: itemParams)))
                return
            }
            run(action.steps[...], formName: formName, generation: generation)
        }
    }

    /// Runs steps in order; each reads the store as the previous steps left it.
    private func run(_ steps: ArraySlice<LangStep>, formName: String?, generation started: Int) {
        guard started == generation, let parsed = currentResult else { return }
        var rest = steps
        while let step = rest.popFirst() {
            switch step {
            case .run(let id, let refType):
                switch refType {
                case .mutation:
                    let args = parsed.mutationStatements.first { $0.statementId == id }
                        .map { parsed.toMutationNode($0, evaluationContext(ErrorSink())).args } ?? .object([:])
                    nextPlanTask += 1
                    let key = nextPlanTask
                    let remaining = rest
                    // Only the query manager is kept across the await: a session whose owner left is
                    // released, and nothing after the await runs.
                    let manager: QueryManager = queries
                    planTasks[key] = Task { @MainActor [weak self] in
                        let ok = await manager.fireMutation(id, args: args)
                        guard let self else { return }
                        self.planTasks[key] = nil
                        guard ok, started == self.generation else { return }
                        self.transaction { self.run(remaining, formName: formName, generation: started) }
                    }
                    return
                case .query:
                    queries.invalidate([id])
                }
            case .continueConversation(let message, let ctx):
                emit(.continueConversation(message: message.string, context: ctx, context(message.string, formName)))
            case .openURL(let written):
                emitOpenURL(written.string, formName: formName)
            case .custom(let name, let params):
                emit(.custom(name: name, params: OpenUIValue(.object(params)), context("", formName)))
            case .set(let target, let valueAST):
                // react-lang evaluates with its plain context: errors here surface in the tree's pass.
                writeState(target, parsed.evaluate(valueAST, evaluationContext(ErrorSink())))
            case .reset(let targets):
                for target in targets {
                    writeState(target, parsed.stateDeclarations[target] ?? .null, pristine: true)
                }
            case .unknown:
                // Skipped silently, as react-lang triggerAction skips step types it does not know.
                continue
            }
        }
    }

    /// `@OpenUrl` reaches `onAction` only for an http or https URL (scheme compared ignoring case,
    /// the text parsed as written: leading spaces or a %-encoded scheme give no scheme); any other
    /// link (`javascript:`, `data:`, `mailto:`, relative) is skipped silently and the plan goes on.
    private func emitOpenURL(_ written: String, formName: String?) {
        guard let url = URL(string: written), isWebURL(url) else { return }
        emit(.openURL(url, OpenUIActionContext(humanFriendlyMessage: "", formName: formName,
                                               formState: formPayload(formName), writtenURL: written)))
    }

    /// A tapped markdown link (http and https only; others are drawn as plain text). Nothing while
    /// the message streams: a link may still be a prefix of its URL (react-ui renders it inert
    /// until the text settles; every control is disabled meanwhile).
    func openLink(_ url: URL) {
        guard !isStreaming else { return }
        emit(.openURL(url, OpenUIActionContext(humanFriendlyMessage: "", formName: nil, formState: formPayload(nil),
                                               writtenURL: url.absoluteString)))
    }

    private func context(_ message: String, _ formName: String?, itemParams: OpenUIValue? = nil) -> OpenUIActionContext {
        OpenUIActionContext(humanFriendlyMessage: message, formName: formName, formState: formPayload(formName),
                            itemParams: itemParams)
    }

    private func emit(_ event: OpenUIActionEvent) {
        inputs.onAction(event)
    }

    /// react-lang `getFormPayload`: `{formName: entry}` when the form has an entry; a form with no
    /// entry yet (untouched) sends only its own empty values, never the whole page state (react-lang
    /// sends the whole state; a form never sends state outside it). Outside a form, the whole state. Read when the step runs.
    func formPayload(_ formName: String?) -> OpenUIState {
        if let formName {
            if let entry = values.get(formName), case .object = entry.kind {
                return OpenUIState(LangObject([(formName, entry)]))
            }
            return OpenUIState(.empty)
        }
        return OpenUIState(values.snapshot)
    }
}
