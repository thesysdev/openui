// react-ui Button/index.tsx: which plans make a primary button validate its form first.

extension OpenUIActionPlanValue {
    /// react-ui Button: a primary button in a form validates it first when a step talks to the
    /// assistant, runs a mutation or is a custom action.
    public var needsFormValidation: Bool {
        steps.contains { step in
            switch step {
            case .continueConversation, .custom: return true
            case .run(_, let refType): return refType == .mutation
            case .openURL, .set, .reset, .unknown: return false
            }
        }
    }
}

// react-ui genui-lib/cardActionUtils.ts `withItemContext` for an ActionPlan.

extension OpenUIActionPlanValue {
    /// react-ui `withItemContext(plan, itemContext)`: a copy whose `@ToAssistant` steps carry
    /// `Selected item: <JSON.stringify(itemContext)>` appended to their context (on a new line
    /// after an existing one; a non-string context is written as JSON first). Other steps are
    /// unchanged. `itemContext` is an object; keys holding `undefined` are dropped, an explicit
    /// null is kept. An empty context returns the plan as it is.
    public func withContext(_ itemContext: OpenUIValue) -> OpenUIActionPlanValue {
        let entries = Self.definedEntries(itemContext)
        guard !entries.isEmpty else { return self }
        let suffix = "Selected item: " + OpenUIValue.record(entries).jsonString
        return OpenUIActionPlanValue(steps: steps.map { step in
            guard case .continueConversation(let message, let context) = step else { return step }
            guard let context, !context.isNull else { return .continueConversation(message: message, context: .string(suffix)) }
            let existing = context.stringValue ?? context.jsonString
            return .continueConversation(message: message, context: .string(existing + "\n" + suffix))
        })
    }

    /// The object's entries without `undefined` ones (`dropUndefined`); a non-object gives none.
    static func definedEntries(_ value: OpenUIValue) -> [(String, OpenUIValue)] {
        guard case .object(let o) = value.kind else { return [] }
        return o.entries.filter { !$0.value.isAbsent }.map { ($0.key, $0.value) }
    }
}

// Constructors for previews and tests (the renderer builds plans from the model's program).

extension OpenUIActionPlanValue {
    /// `Action([@ToAssistant(message, context)])`: continue the conversation with `message`.
    public static func toAssistant(_ message: String, context: String? = nil) -> OpenUIActionPlanValue {
        OpenUIActionPlanValue(steps: [.continueConversation(message: LangText(message), context: context.map { .string($0) })])
    }

    /// `Action([@OpenUrl(url)])`.
    public static func openURL(_ url: String) -> OpenUIActionPlanValue {
        OpenUIActionPlanValue(steps: [.openURL(LangText(url))])
    }
}
