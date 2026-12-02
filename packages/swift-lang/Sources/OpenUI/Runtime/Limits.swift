// Native only: the one place limits are applied while the tree is built (OpenUILimits). A pass
// carries one entry counter and the depth of the walk; prop caps come from each prop's declared
// OpenUIPropLimit. Every cut reports a structured error.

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

    /// The prop's value with its declared cap applied.
    func apply(_ limit: OpenUIPropLimit?, to value: OpenUIValue, component: String, prop: String) -> OpenUIValue {
        guard let limit else { return value }
        switch limit {
        case .tableRows: return capItems(value, limits.tableRows, component, prop)
        case .chartPoints: return capItems(value, limits.chartPoints, component, prop)
        case .items(let n): return capItems(value, n, component, prop)
        case .chartHeight: return clamp(value, 0...max(0, limits.chartHeight), component, prop)
        case .range(let r): return clamp(value, r, component, prop)
        case .markdown: return capText(value, limits.markdownCharacters, component, prop)
        case .characters(let n): return capText(value, n, component, prop)
        }
    }

    /// The caps declared on fields inside a prop's type (object fields, array items, record
    /// values), applied wherever those fields occur in its value. A cut on a nested field is
    /// reported once per field path of this prop (`columns[].options`). Unchanged parts keep their
    /// identity; the walk follows the declared type, so it ends where the declaration does.
    func applyNested(_ prop: OpenUIProp, to value: OpenUIValue, component: String) -> OpenUIValue {
        reportedPaths = []
        return applyNested(prop.type, to: value, component: component, path: prop.name)
    }

    private func applyNested(_ type: OpenUIPropType, to value: OpenUIValue, component: String, path: String) -> OpenUIValue {
        guard type.declaresLimits else { return value }
        switch type {
        case .array(let item):
            guard let items = value.arrayValue else { return value }
            var changed = false
            let out = items.map { v -> OpenUIValue in
                let cut = cuts
                let next = applyNested(item, to: v, component: component, path: path + "[]")
                if cuts != cut { changed = true }
                return next
            }
            return changed ? .array(out) : value
        case .record(let item):
            guard case .object(let o) = value.kind else { return value }
            var changed = false
            let pairs = o.entries.map { e -> (String, OpenUIValue) in
                let cut = cuts
                let next = applyNested(item, to: e.value, component: component, path: path + "{}")
                if cuts != cut { changed = true }
                return (e.key, next)
            }
            return changed ? .record(pairs) : value
        case .object(let fields):
            guard case .object(let o) = value.kind else { return value }
            var changed = false
            let pairs = o.entries.map { e -> (String, OpenUIValue) in
                guard let field = fields.first(where: { $0.name == e.key }) else { return (e.key, e.value) }
                let fieldPath = path + "." + e.key
                let cut = cuts
                var next = e.value
                if let limit = field.limit { next = applyOnce(limit, to: next, component: component, path: fieldPath) }
                if field.hasNestedLimits { next = applyNested(field.type, to: next, component: component, path: fieldPath) }
                if cuts != cut { changed = true }
                return (e.key, next)
            }
            return changed ? .record(pairs) : value
        case .union(let types):
            // The first member whose walk changes something (a union of object shapes).
            for t in types where t.declaresLimits {
                let cut = cuts
                let next = applyNested(t, to: value, component: component, path: path)
                if cuts != cut { return next }
            }
            return value
        case .named(_, let inner):
            return applyNested(inner, to: value, component: component, path: path)
        case .string, .number, .bool, .action, .any, .choice, .component, .literal:
            return value
        }
    }

    /// Paths already reported in this pass (nested caps report once per component and path).
    private var reportedPaths: Set<String> = []

    private func applyOnce(_ limit: OpenUIPropLimit, to value: OpenUIValue, component: String, path: String) -> OpenUIValue {
        let before = errors.count
        let next = apply(limit, to: value, component: component, prop: path)
        if errors.count > before, !reportedPaths.insert(path).inserted {
            errors.removeSubrange(before...)
        }
        return next
    }

    private func capItems(_ value: OpenUIValue, _ n: Int, _ component: String, _ prop: String) -> OpenUIValue {
        let n = max(0, n)
        guard let items = value.arrayValue, items.count > n else { return value }
        report(component, prop, "has \(items.count) items; the first \(n) are shown")
        return .array(Array(items.prefix(n)))
    }

    private func clamp(_ value: OpenUIValue, _ range: ClosedRange<Double>, _ component: String, _ prop: String) -> OpenUIValue {
        guard let n = value.numberValue, n.isFinite, !range.contains(n) else { return value }
        let clamped = min(max(n, range.lowerBound), range.upperBound)
        report(component, prop, "is \(OpenUIValue.number(n).displayString); \(OpenUIValue.number(clamped).displayString) is used")
        return .number(clamped)
    }

    /// Cuts to at most `n` UTF-16 code units, never inside a surrogate pair.
    private func capText(_ value: OpenUIValue, _ n: Int, _ component: String, _ prop: String) -> OpenUIValue {
        let n = max(0, n)
        guard let s = value.stringValue, s.utf16.count > n else { return value }
        report(component, prop, "has \(s.utf16.count) UTF-16 code units; the first \(n) are shown")
        var end = s.utf16.index(s.utf16.startIndex, offsetBy: n)
        if let scalarEnd = end.samePosition(in: s.unicodeScalars) { end = scalarEnd } else { end = s.utf16.index(before: end) }
        return .string(String(s[..<end]))
    }

    /// Counts every cut (nested walks use it to keep unchanged values as they are).
    private var cuts = 0

    private func report(_ component: String, _ prop: String, _ what: String) {
        cuts += 1
        errors.append(OpenUIError(source: .runtime, code: .sizeLimit, message: "\(component).\(prop) \(what)",
                                  component: component, path: prop, hint: "Pass less data to \(component)"))
    }
}
