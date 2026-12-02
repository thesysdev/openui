// Native only: the one place limits are applied while the tree is built (OpenUILimits). A pass
// carries one entry counter and the depth of the walk. Every cut reports a structured error.

/// The budget state of one reconcile pass.
@MainActor
final class LimitPass {
    let limits: OpenUILimits
    /// Slot entries charged so far.
    var entries = 0
    /// Limit errors of this pass, in walk order.
    var errors: [OpenUIError] = []
    private var reportedNodeCap = false
    private var reportedDepth = false

    /// The node cap is reached: walks stop at once.
    var exhausted: Bool { entries >= limits.nodes }

    init(limits: OpenUILimits) { self.limits = limits }

    /// Charges one slot entry; false when the node cap is reached (the entry is dropped, and one
    /// `size-limit` error is reported per pass).
    func charge(component: String) -> Bool {
        if entries < limits.nodes { entries += 1; return true }
        if !reportedNodeCap {
            reportedNodeCap = true
            errors.append(OpenUIError(source: .runtime, code: .sizeLimit,
                                      message: "The message has more than \(limits.nodes) components and values; the rest is not shown",
                                      component: component, hint: "Show fewer items, or page the data with a Query"))
        }
        return false
    }

    /// Errors a skipped subtree reported when it was built, replayed as they were.
    func replay(_ replayed: [OpenUIError]) {
        for e in replayed {
            if e.code == .sizeLimit && e.path == nil {
                guard !reportedNodeCap else { continue }
                reportedNodeCap = true
            }
            if e.code == .depthLimit {
                guard !reportedDepth else { continue }
                reportedDepth = true
            }
            errors.append(e)
        }
    }

    /// Reports a subtree dropped at the depth budget (once per pass).
    func depthExceeded(component: String, prop: String) {
        guard !reportedDepth else { return }
        reportedDepth = true
        errors.append(OpenUIError(source: .runtime, code: .depthLimit,
                                  message: "\(component).\(prop) is nested deeper than \(OpenUILimits.nestingLimit) levels; the deeper part is not shown",
                                  component: component, path: prop, hint: "Flatten the structure"))
    }
}
