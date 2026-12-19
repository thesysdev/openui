// lang-core runtime/evaluate-prop.ts: evaluatePropCore / evaluatePropValue, plus the inline path of
// runtime/evaluator.ts (evaluateElementInline, evaluatePropInline).

extension Evaluator {
    /// How a prop walk recurses into elements: evaluate-tree gives each element its own error scope
    /// (`evaluateElementProps`); the evaluator's inline path keeps the enclosing one.
    enum Recursion { case tree, inline }

    /// lang-core evaluate-prop.ts: evaluatePropCore (a plan read from data loses forged custom steps).
    func evaluatePropCore(_ value: PropValue, reactive: Bool, depth: Int, _ recursion: Recursion) -> PropValue {
        guard charge() else { return .null }
        // A plain array or object shared by several places (one statement used many times) gives the
        // same result each time it is met (when that reported nothing): evaluate it once.
        if let c = value.containerObject, isShared(c), value.isSharedData, extraScope.isEmpty {
            return evaluateSharedProp(value, reactive: reactive, depth: depth, recursion)
        }
        return ownSteps(evaluatePropValue(value, reactive: reactive, depth: depth, recursion), depth: depth)
    }

    private func evaluateSharedProp(_ value: PropValue, reactive: Bool, depth: Int, _ recursion: Recursion) -> PropValue {
        if let hit = propMemoHit(value, reactive, recursion, depth) { return hit }
        let marks = marksNow
        let result = evaluatePropValue(value, reactive: reactive, depth: depth, recursion)
        if marks == marksNow { propMemoStore(value, reactive, recursion, depth, result) }
        return result
    }

    private func recurseElement(_ el: ElementNode, depth: Int, _ recursion: Recursion) -> ElementNode {
        recursion == .tree ? evaluateElementProps(el, depth: depth) : evaluateElementInline(el, depth: depth)
    }

    /// lang-core evaluate-prop.ts: evaluatePropValue.
    private func evaluatePropValue(_ value: PropValue, reactive: Bool, depth: Int, _ recursion: Recursion) -> PropValue {
        if depth >= nestingLimit { return depthFailure() }
        switch value.storage {
        case .undefined, .null, .bool, .number, .string: return value
        case .binding(let b):
            // An already-evaluated binding stays deferred on a bindable prop; elsewhere it reads its state.
            return reactive ? value : getState(b.target)
        case .element(let el): return .element(recurseElement(el, depth: depth + 1, recursion))
        case .plan: return value
        case .array(let a):
            return .array(a.items.map { evaluatePropCore($0, reactive: reactive, depth: depth + 1, recursion) })
        case .expression, .object:
            if let b = reactiveAssignData(value, depth: depth) {
                // lang-core isReactiveAssign: a program-built `{__reactive: "assign", target, expr}`.
                return reactive ? PropValue(storage: .binding(b)) : getState(b.target)
            }
            if value.isASTNode {
                let node = ASTNode.fromData(value, depth: depth)
                if reactive, case .stateRef(let n) = node.kind {
                    return PropValue(storage: .binding(ReactiveAssign(target: n, expr: ASTNode(.stateRef("$value")))))
                }
                let result = evaluate(node, depth: depth + 1, schemaContext: true)
                if let el = elementOf(result) { return .element(recurseElement(el, depth: depth + 1, recursion)) }
                if let a = result.arrayValue {
                    return .array(a.items.map { item in elementOf(item).map { .element(recurseElement($0, depth: depth + 1, recursion)) } ?? item })
                }
                if case .binding(let b) = result.storage, !reactive { return getState(b.target) }
                if !reactive, let b = reactiveAssignData(result, depth: depth) { return getState(b.target) }
                return result
            }
            if let el = elementOf(value) { return .element(recurseElement(el, depth: depth + 1, recursion)) }
            guard let o = value.objectValue else { return value }
            if o.origin == .program && o.get("steps")?.arrayValue != nil { return value }
            var needsEval = false
            for v in o.values {
                switch v.storage {
                case .undefined, .null, .bool, .number, .string: continue
                default: needsEval = true
                }
                if needsEval { break }
            }
            guard needsEval else { return value }
            var b = ObjectBuilder()
            for (k, v) in o.pairs { b.set(k, evaluatePropCore(v, reactive: reactive, depth: depth + 1, recursion)) }
            return .object(b.build())
        }
    }

    /// lang-core isReactiveAssign on program data (host data is inert).
    private func reactiveAssignData(_ v: PropValue, depth: Int) -> ReactiveAssign? {
        guard let o = v.objectValue, o.origin == .program, o.get("__reactive")?.stringValue?.string == "assign" else { return nil }
        let target = o.get("target").map { $0.isUndefined ? "undefined" : $0.jsString().string } ?? "undefined"
        return ReactiveAssign(target: target, expr: ASTNode.fromData(o.get("expr") ?? .undefined, depth: depth))
    }

    /// lang-core evaluator.ts: ownSteps on a plan read from data (`{steps: [...]}` built by the program):
    /// steps typed `custom_action` were not made by a call and are dropped. A plan's own shape, an object
    /// whose only field is `steps`, becomes a typed `ActionPlan` (data steps of known kinds typed, others
    /// `.unknown`). An object with other fields stays data and keeps them (lang-core `{ ...plan, steps }`),
    /// so a data model with a `steps` list still decodes.
    func ownSteps(_ value: PropValue, depth: Int) -> PropValue {
        guard let o = value.objectValue, o.origin == .program, let steps = o.get("steps")?.arrayValue else { return value }
        if o.count == 1 { return .plan(steps.items.compactMap { stepFromData($0, depth: depth) }) }
        func forged(_ step: PropValue) -> Bool {
            guard let s = step.objectValue, s.origin == .program else { return false }
            return s.get("type")?.stringValue?.string == "custom_action"
        }
        guard steps.items.contains(where: forged) else { return value }
        var b = ObjectBuilder()
        for (k, v) in o.pairs { b.set(k, k == "steps" ? .array(steps.items.filter { !forged($0) }) : v) }
        return .object(b.build())
    }

    /// lang-core evaluator.ts: evaluateElementInline (props evaluated in the enclosing error scope).
    func evaluateElementInline(_ el: ElementNode, depth: Int) -> ElementNode {
        if !el.hasDynamicProps { return el }
        guard isShared(el) else { return evaluateElementInlineOnce(el, depth: depth) }
        if let hit = elementMemoHit(el, tree: false, depth: depth) { return hit }
        let marks = marksNow
        let out = evaluateElementInlineOnce(el, depth: depth)
        if marks == marksNow { elementMemoStore(el, tree: false, depth: depth, out) }
        return out
    }

    private func evaluateElementInlineOnce(_ el: ElementNode, depth: Int) -> ElementNode {
        if depth >= nestingLimit { _ = depthFailure(); return el.with(props: .empty, hasDynamicProps: el.hasDynamicProps) }
        var b = ObjectBuilder()
        for (key, value) in el.props.pairs {
            b.set(key, evaluatePropCore(value, reactive: library.isBindable(component: el.typeName, prop: key), depth: depth + 1, .inline))
        }
        return el.with(props: b.build(), hasDynamicProps: el.hasDynamicProps)
    }
}
