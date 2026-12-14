package com.openui.lang

/** lang-core runtime/evaluate-tree.ts: evaluateElementProps, evaluateRoot. */
internal object EvaluateTree {
    /**
     * lang-core evaluate-tree.ts: evaluateElementProps. A static element comes back as the same
     * instance. Each prop reports through its own wrapper; a prop that fails keeps its raw value.
     * A value that would make the tree taller than the budget is null with `depth-limit`.
     */
    fun elementProps(head: Values.ElementHead, scope: Scope, depth: Int, s: EvalScratch): OpenUIElement {
        if (head.static != null && !head.static.hasDynamicProps) return head.static
        val typeName = head.typeName
        val statementId = head.statementId
        val componentId = head.componentId
        val partial = head.partial
        val props = head.props
        if (depth >= NESTING_LIMIT) {
            s.depthLimit()
            return OpenUIElement(typeName, OpenUIObject.Empty, statementId, componentId, partial, true)
        }
        val keys = OwnProperties.keys(props)
        val wrapper = EvalScratch.Wrapper(typeName, statementId)
        val outer = s.wrapper
        s.wrapper = wrapper
        val b = ObjectBuilder(keys.size)
        for (k in keys) {
            wrapper.key = k
            val raw = OwnProperties.get(props, k)!!
            b.set(k, prop(raw, s.library.isBindable(typeName, k), wrapper, scope, depth, s))
        }
        s.wrapper = outer
        return OpenUIElement(typeName, b.build(false), statementId, componentId, partial, true)
    }

    private fun prop(raw: Lowered, reactive: Boolean, wrapper: EvalScratch.Wrapper, scope: Scope, depth: Int, s: EvalScratch): OpenUIValue {
        return try {
            val v = Evaluator.finalize(EvaluateProp.core(raw, reactive, true, scope, depth + 1, s), depth + 1)
            if (fits(depth + 1, v.height)) v else { s.depthLimit(); OpenUIValue.NULL }
        } catch (e: SizeLimitExceeded) {
            if (s.reports(e)) s.reportWrapped(OpenUIError(OpenUIErrorSource.Runtime, OpenUIErrorCode.SizeLimit,
                "Evaluating prop \"${wrapper.key}\" on ${wrapper.typeName} failed: ${e.message}", wrapper.statementId, wrapper.typeName))
            s.wrapper = wrapper
            OpenUIValue.NULL
        } catch (e: QueryCycleError) {
            s.wrapper = wrapper
            s.reportRaw(e.message!!)
            Evaluator.finalize(raw, depth + 1)
        }
    }

    /** lang-core evaluate-tree.ts: evaluateRoot: `root`, or the component a runtime entry picks; null if none. */
    fun evaluateRoot(program: Program, s: EvalScratch): OpenUIElement? {
        val root = program.root
        if (root != null) { val head = Values.elementHead(root); if (head != null) return elementProps(head, s.root, 0, s) }
        val expr = program.rootExpression ?: return null
        val value = try {
            Evaluator.evaluate(expr, true, s.root, 0, s)
        } catch (e: SizeLimitExceeded) {
            if (s.reports(e)) s.reportWrapped(OpenUIError.sizeLimit("root", e.message!!))
            return null
        } catch (e: QueryCycleError) {
            s.reportRaw(e.message!!)
            return null
        }
        val head = Values.elementHead(value)
        if (head != null) return elementProps(head, s.root, 0, s)
        s.reportWrapped(OpenUIError(OpenUIErrorSource.Runtime, OpenUIErrorCode.NoRoot, "root does not evaluate to a component", "root"))
        return null
    }
}
