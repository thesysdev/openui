package com.openui.lang

/**
 * lang-core runtime/evaluate-prop.ts: evaluatePropCore, with one direct mode switch instead of
 * recursion callbacks. `tree` (evaluate-tree.ts) recurses into elements with their own error
 * wrapper and returns final values; inline (evaluator.ts evaluateElementInline) stays inside the
 * evaluator. Host-built containers are inert and returned unchanged.
 */
internal object EvaluateProp {
    private fun isObjectish(v: Lowered): Boolean = when (v) {
        is Lowered.Value -> v.pv.let { it !is OpenUIValue.Null && it !is OpenUIValue.Bool && it !is OpenUIValue.Num && it !is OpenUIValue.Str }
        is Lowered.Expr, is LArr, is LObj, is LElement -> true
    }

    /** lang-core evaluate-prop.ts: evaluatePropCore. Only real calls make custom steps: a plan read from data loses them. */
    fun core(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        if (value is LArr || value is LObj || value is LElement || (value is Lowered.Value && holdsAstData(value.pv)))
            return shared(value, reactive, tree, scope, depth, s)
        return coreOnce(value, reactive, tree, scope, depth, s)
    }

    /**
     * A dynamic container may be shared (a statement used many times, a DAG): it is evaluated once per
     * (container, reactive, tree, scope) and pass, with the evaluate replay contract (the errors its
     * evaluation reported are replayed; lang-core recomputes it). Results that hit the depth limit are
     * kept per entry depth only.
     */
    private fun shared(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val hit = s.propMemo(value, reactive, tree, scope, depth)
        if (hit != null) {
            s.replay(hit.logStart, hit.logEnd, hit.base)
            if (hit.limited) s.depthLimit()
            val reach = depth + hit.height - 1
            if (reach > s.reached) s.reached = reach
            return hit.value
        }
        val logStart = s.log.size
        val base = s.wrapper
        val reachedBefore = s.reached
        val hitsBefore = s.limitHits
        s.reached = depth
        val r = coreOnce(value, reactive, tree, scope, depth, s)
        val height = s.reached - depth + 1
        if (reachedBefore > s.reached) s.reached = reachedBefore
        s.storePropMemo(value, reactive, tree, scope, EvalEntry(r, height, s.limitHits != hitsBefore, depth, logStart, s.log.size, base))
        return r
    }

    private fun coreOnce(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val r = propValue(value, reactive, tree, scope, depth, s)
        val p = if (Plans.isProgramPlan(r)) Plans.toPlan(r, depth).lw() else r
        return if (tree) Evaluator.finalize(p, depth).lw() else p
    }

    private fun recurseElement(el: Lowered, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        if (!tree) return elementInline(el, scope, depth, s)
        val head = Values.elementHead(el) ?: return el
        return EvaluateTree.elementProps(head, scope, depth, s).lw()
    }

    private fun out(v: Lowered, tree: Boolean, depth: Int): Lowered = if (tree) Evaluator.finalize(v, depth).lw() else v

    private fun propValue(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        s.work(1)
        if (depth >= NESTING_LIMIT) { s.depthLimit(); return Lowered.NULL }
        if (depth > s.reached) s.reached = depth
        when (value) {
            is Lowered.Value -> when (val p = value.pv) {
                is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str -> return value
                is ReactiveAssign -> return if (reactive) value else s.getState(p.target)
                // A static container without AST-shaped program data holds no dynamic part (plans and
                // dynamic elements are lowered to dynamic forms), so evaluating it gives an equal value:
                // it is returned as is, unwalked. One holding AST data (an @Each item) is walked, memoized.
                is OpenUIArray -> if (!p.hasAstData) return value
                is OpenUIObject -> if (!p.hasAstData) return value
                is OpenUIElement, is OpenUIActionPlanValue -> {}
            }
            is Lowered.Expr -> return expression(value.ast, reactive, tree, scope, depth, s)
            is LArr, is LObj, is LElement -> {}
        }
        // lang-core evaluate-prop.ts: AST-shaped program data is evaluated as a node.
        if (AstData.isAstData(value)) return expression(AstData.fromData(value, depth), reactive, tree, scope, depth, s)
        if (JsCoercion.isArray(value)) return mapArray(value, reactive, tree, scope, depth, s)
        if (Values.isElement(value)) return recurseElement(value, tree, scope, depth + 1, s)
        if (Plans.isProgramPlan(value)) return value
        if (value is LObj || value.pv is OpenUIObject) return plainObject(value, reactive, tree, scope, depth, s)
        return value
    }

    private fun expression(value: AstNode, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        if (value is AstNode.StateRef && reactive) return ReactiveAssign(value.name, EvaluatorCalls.VALUE_REF).lw()
        val result = Evaluator.evaluate(value, true, scope, depth, s)
        if (Values.isElement(result)) return recurseElement(result, tree, scope, depth + 1, s)
        if (JsCoercion.isArray(result)) {
            val n = JsCoercion.arrayLength(result)
            var changed = false
            val items = Array(n) {
                val item = JsCoercion.arrayItem(result, it)
                val next = if (Values.isElement(item)) recurseElement(item, tree, scope, depth + 1, s) else out(item, tree, depth + 1)
                if (next !== item) changed = true
                next
            }
            return if (!changed) result else Values.array(items)
        }
        val binding = result.pv as? ReactiveAssign
        if (binding != null && !reactive) return s.getState(binding.target)
        return out(result, tree, depth)
    }

    private fun mapArray(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val n = JsCoercion.arrayLength(value)
        var changed = false
        val items = Array(n) {
            val item = JsCoercion.arrayItem(value, it)
            val next = core(item, reactive, tree, scope, depth + 1, s)
            if (next !== item) changed = true
            next
        }
        return if (!changed) value else Values.array(items)
    }

    private fun plainObject(value: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val keys = OwnProperties.keys(value)
        var needsEval = false
        for (k in keys) if (isObjectish(OwnProperties.get(value, k)!!)) { needsEval = true; break }
        if (!needsEval) return value
        val b = LoweredObjectBuilder(keys.size)
        var changed = false
        for (k in keys) {
            val v = OwnProperties.get(value, k)!!
            val next = core(v, reactive, tree, scope, depth + 1, s)
            if (next !== v) changed = true
            b.set(k, next)
        }
        return if (!changed) value else b.build()
    }

    /** lang-core evaluator.ts: evaluateElementInline. A static element is returned as is. */
    fun elementInline(el: Lowered, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val head = Values.elementHead(el) ?: return el
        if (head.static != null && !head.static.hasDynamicProps) return el
        if (depth >= NESTING_LIMIT) { s.depthLimit(); return Lowered.NULL }
        val keys = OwnProperties.keys(head.props)
        val b = LoweredObjectBuilder(keys.size)
        for (k in keys) b.set(k, core(OwnProperties.get(head.props, k)!!, s.library.isBindable(head.typeName, k), false, scope, depth + 1, s))
        return b.buildElement(head.typeName, head.statementId, head.componentId, head.partial)
    }
}
