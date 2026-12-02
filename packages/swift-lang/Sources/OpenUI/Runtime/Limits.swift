// Native only: the one place limits are applied while the tree is built (OpenUILimits). A pass
// carries one entry counter and the depth of the walk. Every cut reports a structured error.

/// The budget state of one reconcile pass.
@MainActor
final class LimitPass {
    /// Slot entries charged so far.
    var entries = 0
    /// Limit errors of this pass, in walk order.
    var errors: [OpenUIError] = []
    /// Values visited by walks that look for components in data (`walkSteps`).
    var steps = 0
    private var reportedNodeCap = false
    private var reportedDepth = false
    private var reportedSteps = false

    /// The node cap is reached: walks stop at once.
    var exhausted: Bool { entries >= OpenUILimits.nodes }

    /// Charges one slot entry; false when the node cap is reached (the entry is dropped, and one
    /// `size-limit` error is reported per pass).
    func charge(component: String) -> Bool {
        if entries < OpenUILimits.nodes { entries += 1; return true }
        if !reportedNodeCap {
            reportedNodeCap = true
            errors.append(OpenUIError(source: .runtime, code: .sizeLimit,
                                      message: "The message has more than \(OpenUILimits.nodes) components and values; the rest is not shown",
                                      component: component, hint: "Show fewer items, or page the data with a Query"))
        }
        return false
    }

    /// Charges one visited value of a walk through data; false when `walkSteps` is reached (the
    /// rest is not walked, and one `size-limit` error is reported per pass).
    func step(component: String, prop: String) -> Bool {
        guard hasSteps(component: component, prop: prop) else { return false }
        steps += 1
        return true
    }

    /// Whether `walkSteps` is not reached yet; when it is, the cut is reported (once per pass).
    func hasSteps(component: String, prop: String) -> Bool {
        if steps < OpenUILimits.walkSteps { return true }
        if !reportedSteps {
            reportedSteps = true
            errors.append(OpenUIError(source: .runtime, code: .sizeLimit,
                                      message: "\(component).\(prop) holds more than \(OpenUILimits.walkSteps) values; the rest is not searched for components",
                                      component: component, path: prop, hint: "Show fewer items, or page the data with a Query"))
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
            if e.code == .sizeLimit && e.path != nil {
                guard !reportedSteps else { continue }
                reportedSteps = true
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
