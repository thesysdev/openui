// react-lang hooks/useOpenUIState.ts `triggerAction` and `getFormPayload`, and react-ui Button's
// validate-before-acting rule. A plan runs synchronously up to its first mutation (as a JavaScript
// async function runs up to its first await); the rest runs after the mutation settles, unless the
// message was replaced, deactivated or got a new provider meanwhile (the session generation).
import Foundation

extension OpenUISession {
    /// A press of a button or a pressable row (`OpenUIPress`): the same call for a finger and a
    /// script. `includesForm: false` sends no form name and the page state (react-ui ListBlock).
    /// `form`: the form the press is made in (validated, and its name and state sent).
    /// `formName`: the form to send instead of `form`. `itemContext`: react-ui
    /// `withItemContext` (an object): appended to the plan's `@ToAssistant` contexts, or, with no
    /// action, the params of a `continue_conversation` (react-lang's legacy action path).
    /// `runKey`: the plan counts as running under this key until its last step ran
    /// (`OpenUIActionPlan.isRunning`).
    func press(_ node: Node, label: String, action: OpenUIActionPlanValue?, validatesForm: Bool, includesForm: Bool,
               form: FormScope? = nil, formName override: String? = nil, itemContext: OpenUIValue? = nil, runKey: String? = nil) {
        // Controls are disabled while streaming (react-ui); a scripted or custom press is too.
        guard !isStreaming, !node.detached, currentResult != nil else { return }
        let scope = includesForm ? form : nil
        if validatesForm, let scope, !validateForm(scope) { return }
        let formName = override ?? formName(scope)
        transaction {
            if !actionErrors.isEmpty { actionErrors = []; refreshNeeded = true }
            guard let action else {
                if let itemContext {
                    let params = OpenUIActionPlanValue.definedEntries(itemContext)
                    emit(.continueConversation(message: label, context: nil,
                                               context(label, formName, params: .record(params))))
                } else {
                    emit(.continueConversation(message: label, context: nil, context(label, formName)))
                }
                return
            }
            let plan = itemContext.map { action.withContext($0) } ?? action
            var done: (@MainActor () -> Void)?
            if let runKey {
                planStarted(runKey)
                done = { [weak self] in self?.planEnded(runKey) }
            }
            run(plan.steps[...], formName: formName, generation: generation, done: done)
        }
    }

    /// Runs steps in order; each reads the store as the previous steps left it. `done` runs once,
    /// when the last step ran or the plan stopped.
    private func run(_ steps: ArraySlice<LangStep>, formName: String?, generation started: Int,
                     done: (@MainActor () -> Void)? = nil) {
        guard started == generation, let parsed = currentResult else { done?(); return }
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
                        guard ok, started == self.generation else { done?(); return }
                        self.transaction { self.run(remaining, formName: formName, generation: started, done: done) }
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
            case .unknown(let value):
                // Reported and skipped; react-lang triggerAction ignores step types it does not know.
                actionErrors.append(langUnknownStepError(value, statementId: nil))
                refreshNeeded = true
            }
        }
        done?()
    }

    private func emitOpenURL(_ written: String, formName: String?) {
        guard let url = URL(string: written) else {
            actionErrors.append(OpenUIError(source: .runtime, code: .runtimeError,
                                            message: "@OpenUrl(\"\(written)\") is not a URL; nothing was opened",
                                            hint: "Pass a full URL such as https://example.com"))
            refreshNeeded = true
            return
        }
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

    private func context(_ message: String, _ formName: String?, params: OpenUIValue? = nil) -> OpenUIActionContext {
        OpenUIActionContext(humanFriendlyMessage: message, formName: formName, formState: formPayload(formName),
                            legacyParams: params)
    }

    private func emit(_ event: OpenUIActionEvent) {
        inputs.onAction(event)
    }

    /// react-lang `getFormPayload`: `{formName: entry}` when the form has an entry, else the whole
    /// state, read when the step runs.
    func formPayload(_ formName: String?) -> OpenUIState {
        if let formName, let entry = values.get(formName), case .object = entry.kind {
            return OpenUIState(LangObject([(formName, entry)]))
        }
        return OpenUIState(values.snapshot)
    }
}
