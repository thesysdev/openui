// lang-core runtime/evaluate-tree.ts: evaluateElementProps, evaluateRoot; and the public `evaluate`
// entry point of runtime/evaluator.ts.

extension Evaluator {
    /// lang-core evaluate-tree.ts: evaluateElementProps. A static element is returned as the same
    /// instance; a failing library call in a prop is reported as
    /// `Evaluating prop "<key>" on <Type> failed: <message>`.
    func evaluateElementProps(_ el: ElementNode, depth: Int) -> ElementNode {
        if !el.hasDynamicProps { return el }
        // An element shared by several places evaluates once when that reported nothing.
        guard isShared(el) else { return evaluateElementPropsOnce(el, depth: depth) }
        if let hit = elementMemoHit(el, tree: true, depth: depth) { return hit }
        let marks = marksNow
        let out = evaluateElementPropsOnce(el, depth: depth)
        if marks == marksNow { elementMemoStore(el, tree: true, depth: depth, out) }
        return out
    }

    private func evaluateElementPropsOnce(_ el: ElementNode, depth: Int) -> ElementNode {
        if depth >= nestingLimit { _ = depthFailure(); return el.with(props: .empty, hasDynamicProps: true) }
        let saved = report
        var key = ""
        let sink = self.sink
        report = { message in
            sink?(OpenUIError(source: .runtime, code: .runtimeError,
                              message: "Evaluating prop \"\(key)\" on \(el.typeName) failed: \(message)",
                              statementId: el.statementId, component: el.typeName,
                              hint: "Check the expression used for prop \"\(key)\""))
        }
        var b = ObjectBuilder()
        let savedDepth = (depthReported, depthElement)
        depthElement = el
        for (k, value) in el.props.pairs {
            key = k
            depthReported = false // one depth-limit per prop and evaluation pass
            let evaluated = evaluatePropCore(value, reactive: library.isBindable(component: el.typeName, prop: k), depth: depth + 1, .tree)
            if let message = aborted {
                // lang-core: the prop keeps its raw value and the exception is reported.
                aborted = nil
                b.set(k, value)
                report?(message)
            } else { b.set(k, evaluated) }
        }
        report = saved
        (depthReported, depthElement) = savedDepth
        return el.with(props: b.build(), hasDynamicProps: true)
    }

    /// lang-core evaluate-tree.ts: evaluateRoot.
    func evaluateRoot(_ result: ParseResult) -> ElementNode? {
        currentStatementId = result.root?.statementId ?? "root"
        if let root = result.root { return evaluateElementProps(root, depth: 0) }
        guard let expr = result.rootExpression else { return nil }
        let value = evaluate(expr, depth: 0, schemaContext: true)
        if let el = elementOf(value) { return evaluateElementProps(el, depth: 1) }
        sink?(OpenUIError(source: .runtime, code: .noRoot, message: "root does not evaluate to a component", statementId: "root"))
        return nil
    }
}

extension ParseResult {
    /// lang-core evaluate-tree.ts `evaluateRoot`: the root element with every prop evaluated against
    /// `ctx` (or the component a runtime entry picks). Runtime diagnostics go to `ctx.reportError`.
    public func evaluateRoot(_ ctx: EvaluationContext) -> ElementNode? {
        // A pass costs at most two budgets: one for the root, one shared by every later evaluation
        // on this result (queries, mutations, presses, bindings) until the next root evaluation.
        passBudget.reset()
        return Evaluator(self, ctx, budget: EvaluationBudget()).evaluateRoot(self)
    }

    /// lang-core evaluator.ts `evaluate`: one expression (for example a `@Set` step's `valueAST`)
    /// against `ctx`. Library-call failures are reported to `ctx.reportError` as `runtime-error`.
    public func evaluate(_ node: ASTNode, _ ctx: EvaluationContext) -> PropValue {
        let ev = Evaluator(self, ctx)
        ev.report = { message in ctx.reportError(OpenUIError(source: .runtime, code: .runtimeError, message: message)) }
        let v = ev.evaluate(node, depth: 0)
        if let message = ev.aborted { ev.report?(message); return .null }
        return v
    }
}
