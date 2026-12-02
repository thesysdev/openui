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
