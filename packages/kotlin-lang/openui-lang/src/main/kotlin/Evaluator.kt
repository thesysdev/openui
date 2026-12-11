package com.openui.lang

/**
 * lang-core runtime/evaluator.ts: EvaluationContext, the injected request-scoped values. `state`
 * holds `$name` values (lang-core getState), `queryResults` the results the host fetched, and
 * `mutationResults` mutation statuses (lang-core resolveRef); functions and actions come from the
 * [Library]. Every runtime diagnostic goes to `reportError`. `registeredQueries`: the queries the
 * host's query manager holds; a query outside it reads null, not its defaults (lang-core getResult
 * of a query it never registered, as while the message streams). Null: every query reads its defaults.
 */
@OpenUIInternalApi
public class EvaluationContext(
    public val state: OpenUIObject = OpenUIObject.Empty,
    public val queryResults: Map<String, OpenUIValue> = emptyMap(),
    public val mutationResults: Map<String, MutationResult> = emptyMap(),
    public val reportError: (OpenUIError) -> Unit = {},
    public val registeredQueries: Set<String>? = null,
)

/** A query's defaults read themselves through other queries (lang-core overflows its stack here). */
internal class QueryCycleError : RuntimeException("Maximum call stack size exceeded") {
    override fun fillInStackTrace(): Throwable = this
}

/** Own-property reads (lang-core reads properties through the prototype). */
internal object OwnProperties {
    private fun arrayIndex(key: String): Int {
        if (!ObjectBuilder.isArrayIndex(key)) return -1
        val l = key.toLong()
        return if (l > Int.MAX_VALUE) -1 else l.toInt()
    }

    fun get(v: OpenUIValue, key: String): OpenUIValue? = when (v) {
        is OpenUIObject -> v[key]
        is OpenUIArray -> { val i = arrayIndex(key); if (i >= 0) (if (i < v.array.size) v.array[i] else null) else if (key == "length") OpenUIValue.Num(v.array.size.toDouble()) else null }
        is OpenUIValue.Str -> { val i = arrayIndex(key); if (i >= 0) (if (i < v.value.length) OpenUIValue.Str(v.value[i].toString()) else null) else if (key == "length") OpenUIValue.Num(v.value.length.toDouble()) else null }
        is OpenUIElement -> elementField(key, v.typeName, v.partial, v.hasDynamicProps, v.componentId, v.statementId) ?: if (key == "props") v.props else null
        is OpenUIActionPlanValue -> if (key == "steps") OpenUIArray(Array(v.stepArray.size) { OrderedJson.stepData(v.stepArray[it]) }, false) else null
        is ReactiveAssign -> when (key) {
            "__reactive" -> OpenUIValue.Str("assign")
            "target" -> OpenUIValue.Str(v.target)
            "expr" -> AstData.toData(v.expr)
            else -> null
        }
        is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num -> null
    }

    fun get(v: Lowered, key: String): Lowered? = when (v) {
        is Lowered.Value -> get(v.pv, key)?.lw()
        is LObj -> { val i = v.indexOf(key); if (i < 0) null else v.values[i] }
        is LArr -> { val i = arrayIndex(key); if (i >= 0) (if (i < v.items.size) v.items[i] else null) else if (key == "length") OpenUIValue.Num(v.items.size.toDouble()).lw() else null }
        is LElement -> elementField(key, v.typeName, v.partial, true, v.componentId, v.statementId)?.lw() ?: if (key == "props") v.props else null
        is Lowered.Expr -> get(AstData.toData(v.ast), key)?.lw()
    }

    /** An element's fields as lang-core's element objects carry them (`props` is the caller's). */
    private fun elementField(key: String, typeName: String, partial: Boolean, dynamic: Boolean, componentId: String?, statementId: String?): OpenUIValue? = when (key) {
        "type" -> OpenUIValue.Str("element")
        "typeName" -> OpenUIValue.Str(typeName)
        "partial" -> OpenUIValue.of(partial)
        "hasDynamicProps" -> OpenUIValue.of(dynamic)
        "componentId" -> componentId?.let { OpenUIValue.Str(it) }
        "statementId" -> statementId?.let { OpenUIValue.Str(it) }
        else -> null
    }

    /** Own enumerable keys in JS order. */
    fun keys(v: OpenUIValue): List<String> = when (v) {
        is OpenUIObject -> v.keys
        is OpenUIArray -> List(v.array.size) { it.toString() }
        is OpenUIActionPlanValue -> listOf("steps")
        is ReactiveAssign -> listOf("__reactive", "target", "expr")
        is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is OpenUIElement -> emptyList()
    }

    fun keys(v: Lowered): List<String> = when (v) {
        is Lowered.Value -> keys(v.pv)
        is LObj -> v.keys.asList()
        is LArr -> List(v.items.size) { it.toString() }
        is Lowered.Expr, is LElement -> emptyList()
    }
}

/** One evaluation scope: the root, or one `@Each` item (lang-core childCtx). Holds the shared-node memo. */
internal class Scope(@JvmField val parent: Scope?, @JvmField val varName: String?, @JvmField val item: Lowered?) {
    /** Shared node → clean entries [no schema context, schema context]. */
    @JvmField var memo: java.util.IdentityHashMap<AstNode, Array<EvalEntry?>>? = null
    /** Shared node → entries that hit the depth limit, kept per (schema context, entry depth). */
    @JvmField var limited: java.util.IdentityHashMap<AstNode, HashMap<Int, EvalEntry>>? = null

    /** A reusable entry at `depth`: a clean one that fits, else a limited one made at this depth. */
    fun entry(node: AstNode, sc: Boolean, depth: Int): EvalEntry? {
        val clean = memo?.get(node)?.get(if (sc) 1 else 0)
        if (clean != null && fits(depth, clean.height)) return clean
        return limited?.get(node)?.get(depth * 2 + (if (sc) 1 else 0))
    }

    fun store(node: AstNode, sc: Boolean, e: EvalEntry) {
        if (e.limited) {
            val m = limited ?: java.util.IdentityHashMap<AstNode, HashMap<Int, EvalEntry>>().also { limited = it }
            (m[node] ?: HashMap<Int, EvalEntry>(2).also { m[node] = it })[e.depth * 2 + (if (sc) 1 else 0)] = e
            return
        }
        val m = memo ?: java.util.IdentityHashMap<AstNode, Array<EvalEntry?>>().also { memo = it }
        val slots = m[node] ?: arrayOfNulls<EvalEntry>(2).also { m[node] = it }
        slots[if (sc) 1 else 0] = e
    }
}

/**
 * A memoized shared-node evaluation: its value, budget height, its range in the report log, and the
 * prop wrapper that was current when it was computed (`base`, see [EvalScratch.replay]).
 */
internal class EvalEntry(
    @JvmField val value: Lowered,
    @JvmField val height: Int,
    @JvmField val limited: Boolean,
    @JvmField val depth: Int,
    @JvmField val logStart: Int,
    @JvmField val logEnd: Int,
    @JvmField val base: Any?,
)

/**
 * Per-evaluation scratch (one per public evaluating call, and one per state default). The
 * program is never written. Reports go to the context's sink and to `log`, so a memo hit replays
 * them: raw function messages are rewrapped with the current prop (lang-core recomputes them there).
 */
internal class EvalScratch(
    @JvmField val library: Library,
    @JvmField val program: Program?,
    @JvmField val ctx: EvaluationContext?,
    /** lang-core stateDefault: `getState` reads the defaults declared above. */
    @JvmField val declared: Map<String, OpenUIValue>?,
    @JvmField val extraScope: OpenUIObject?,
    /** The work and string budget this call draws from (shared by the calls of one pass, see [ParseResult]). */
    @JvmField val budget: EvaluationBudget = EvaluationBudget(),
) {
    /**
     * A report: a raw evaluator message (with the wrapper it was reported under and the error it gave)
     * or an error raised by a prop's own failure.
     */
    class LogEntry(@JvmField val raw: String?, @JvmField val wrapped: OpenUIError?, @JvmField val under: Wrapper?, @JvmField val emitted: OpenUIError?)

    /** The prop being evaluated (lang-core evaluate-tree report closure). */
    class Wrapper(@JvmField val typeName: String, @JvmField val statementId: String?) {
        @JvmField var key: String = ""
    }

    @JvmField val log = ArrayList<LogEntry>()
    @JvmField var wrapper: Wrapper? = null
    @JvmField var reached = 0
    @JvmField var limitHits = 0
    /** Query defaults are evaluated with the host's context, whose report goes nowhere (reference.ts resolveRef). */
    private var muted = 0
    /** Props that already reported `depth-limit` in this pass: (element wrapper by identity, prop key); null wrapper for a bare evaluate. */
    private val depthReported = java.util.IdentityHashMap<Any, HashSet<String>>()
    private var collation: LocaleCompare? = null
    @JvmField val root = Scope(null, null, null)
    /** Query defaults per name in the root scope (lang-core resolves them with the outer context). */
    private val queryDefaults = HashMap<String, EvalEntry>()
    /** Query-default results that hit the depth limit, by "name@depth". */
    private val queryDefaultsLimited = HashMap<String, EvalEntry>()
    /** Shared dynamic prop containers evaluated in this pass (see EvaluateProp.shared). */
    private var props: java.util.IdentityHashMap<Any, ArrayList<PropMemo>>? = null

    class PropMemo(@JvmField val reactive: Boolean, @JvmField val tree: Boolean, @JvmField val scope: Scope, @JvmField val e: EvalEntry)

    fun propMemo(v: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, depth: Int): EvalEntry? {
        val list = props?.get(v.pv ?: v) ?: return null
        for (m in list) {
            if (m.reactive != reactive || m.tree != tree || m.scope !== scope) continue
            val e = m.e
            if (if (e.limited) e.depth == depth else fits(depth, e.height)) return e
        }
        return null
    }

    fun storePropMemo(v: Lowered, reactive: Boolean, tree: Boolean, scope: Scope, e: EvalEntry) {
        val m = props ?: java.util.IdentityHashMap<Any, ArrayList<PropMemo>>().also { props = it }
        val key: Any = v.pv ?: v
        val list = m[key] ?: ArrayList<PropMemo>(2).also { m[key] = it }
        // Clean entries replace clean ones; limited ones are kept per entry depth (at most NESTING_LIMIT).
        if (!e.limited) list.removeAll { it.reactive == reactive && it.tree == tree && it.scope === scope && !it.e.limited }
        list.add(PropMemo(reactive, tree, scope, e))
    }
    private val queryInProgress = HashSet<String>()

    fun work(n: Int) = budget.work(n)

    fun built(str: String): String = budget.built(str)

    fun reports(e: SizeLimitExceeded): Boolean = budget.reports(e)

    fun localeCompare(): LocaleCompare = collation ?: LocaleCompare().also { collation = it }

    private fun emit(e: OpenUIError) { ctx?.reportError?.invoke(e) }

    private fun wrap(w: Wrapper?, msg: String): OpenUIError =
        if (w == null) OpenUIError(OpenUIErrorSource.Runtime, OpenUIErrorCode.RuntimeError, msg)
        else OpenUIError(OpenUIErrorSource.Runtime, OpenUIErrorCode.RuntimeError,
            "Evaluating prop \"${w.key}\" on ${w.typeName} failed: $msg", w.statementId, w.typeName,
            hint = "Check the expression used for prop \"${w.key}\"")

    /** lang-core `context.reportError(message)`. */
    fun reportRaw(msg: String) {
        if (muted > 0) return
        val w = wrapper
        val e = wrap(w, msg)
        log.add(LogEntry(msg, null, w, e))
        emit(e)
    }

    /** An error raised by a prop's own failure (evaluate-tree's catch). */
    fun reportWrapped(e: OpenUIError) {
        if (muted > 0) return
        log.add(LogEntry(null, e, null, null))
        emit(e)
    }

    /**
     * Replays a memo entry's reports as lang-core's recomputation would make them. A raw message
     * reported directly under the entry's own `base` wrapper is re-wrapped with the current prop
     * (lang-core recomputes the expression there). One reported inside a nested element's own props
     * (another wrapper) is replayed exactly as first reported: lang-core re-evaluates that element as
     * itself (nested evaluateElementProps), so its errors keep that element's statement, component
     * and prop.
     */
    fun replay(from: Int, to: Int, base: Any?) {
        for (i in from until to) {
            val e = log[i]
            if (e.raw == null) { reportWrapped(e.wrapped!!); continue }
            if (e.under === base) { reportRaw(e.raw); continue }
            if (muted > 0) continue
            log.add(LogEntry(e.raw, null, e.under, e.emitted))
            emit(e.emitted!!)
        }
    }

    /**
     * Evaluation nested past [NESTING_LIMIT] (or a memo hit on such a result): report `depth-limit`
     * once per evaluation pass per prop (shared decision across lang-core ports); the part is null.
     */
    fun depthLimit() {
        limitHits++
        val w = wrapper
        val keys = depthReported.getOrPut(w ?: NO_WRAPPER) { HashSet(2) }
        if (!keys.add(w?.key ?: "")) return
        emit(OpenUIError.depthLimit(w?.statementId, w?.typeName))
    }

    /** lang-core getState: `extraScope[name] ?? getState(name)`, where getState is `store.get(name) ?? null`. */
    fun getState(name: String): Lowered {
        val scoped = extraScope?.get(name)
        if (scoped != null && scoped !is OpenUIValue.Null) return scoped.lw()
        if (declared != null) { val d = declared[name]; return if (d == null || d is OpenUIValue.Null) Lowered.NULL else d.lw() }
        val v = ctx?.state?.get(name)
        return if (v == null || v is OpenUIValue.Null) Lowered.NULL else v.lw()
    }

    /** lang-core `context.resolveRef(name)` (reference.ts:88-93), with the `@Each` scope chain. */
    fun resolveRef(name: String, scope: Scope, depth: Int): Lowered {
        var s: Scope? = scope
        while (s != null) {
            if (s.varName == name) return s.item!!
            s = s.parent
        }
        val p = program ?: return Lowered.NULL
        val c = ctx ?: return Lowered.NULL
        val query = p.queryById[name]
        if (query != null) {
            c.queryResults[name]?.let { return it.lw() }
            if (c.registeredQueries != null && name !in c.registeredQueries) return Lowered.NULL
            val defaults = query.defaultsAst ?: return Lowered.NULL
            val clean = queryDefaults[name]
            val hit = if (clean != null && fits(depth, clean.height)) clean else queryDefaultsLimited["$name@$depth"]
            if (hit != null) {
                if (hit.limited) depthLimit()
                return hit.value
            }
            if (!queryInProgress.add(name)) throw QueryCycleError()
            muted++
            try {
                val logStart = log.size
                val base = wrapper
                val reachedBefore = reached
                val hitsBefore = limitHits
                reached = depth
                val v = Evaluator.evaluate(defaults, false, root, depth + 1, this)
                val height = reached - depth + 1
                if (reachedBefore > reached) reached = reachedBefore
                val entry = EvalEntry(v, height, limitHits != hitsBefore, depth, logStart, log.size, base)
                if (entry.limited) queryDefaultsLimited["$name@$depth"] = entry else queryDefaults[name] = entry
                return v
            } finally {
                muted--
                queryInProgress.remove(name)
            }
        }
        if (p.mutationIds.contains(name)) return (c.mutationResults[name] ?: MutationResult.IDLE).toValue().lw()
        return Lowered.NULL
    }
}

/** Key of [EvalScratch]'s depth-report set for evaluation outside any element prop. */
private val NO_WRAPPER = Any()

/** lang-core runtime/evaluator.ts. Internal values are [Lowered]; only public entry points finalize. */
internal object Evaluator {
    /** lang-core evaluator.ts: evaluate(node, context, schemaCtx?). `sc`: a schema context is passed. */
    fun evaluate(node: AstNode, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        s.work(1)
        if (depth >= NESTING_LIMIT) { s.depthLimit(); return Lowered.NULL }
        if (depth > s.reached) s.reached = depth
        if (node.shared) return shared(node, sc, scope, depth, s)
        return node(node, sc, scope, depth, s)
    }

    /** A statement's shared result, memoized per scope by identity (plan §10.1). */
    private fun shared(node: AstNode, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val hit = scope.entry(node, sc, depth)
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
        val value = node(node, sc, scope, depth, s)
        val height = s.reached - depth + 1
        if (reachedBefore > s.reached) s.reached = reachedBefore
        scope.store(node, sc, EvalEntry(value, height, s.limitHits != hitsBefore, depth, logStart, s.log.size, base))
        return value
    }

    private fun node(node: AstNode, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered = when (node) {
        is AstNode.Str -> node.pv.lw()
        is AstNode.Num -> node.pv.lw()
        is AstNode.Bool -> OpenUIValue.of(node.value).lw()
        is AstNode.Null, is AstNode.Ph -> Lowered.NULL
        is AstNode.StateRef -> s.getState(node.name)
        is AstNode.Ref -> s.resolveRef(node.name, scope, depth)
        is AstNode.RuntimeRef -> s.resolveRef(node.name, scope, depth)
        is AstNode.Arr -> Values.array(Array(node.elArray.size) { evaluate(node.elArray[it], false, scope, depth + 1, s) })
        is AstNode.Obj -> obj(node, scope, depth, s)
        is AstNode.Comp -> EvaluatorCalls.comp(node, sc, scope, depth, s)
        is AstNode.BinOp -> binary(node, scope, depth, s)
        is AstNode.UnaryOp -> {
            val v = evaluate(node.operand, false, scope, depth + 1, s)
            if (node.op == UnaryOperator.Not) OpenUIValue.of(!JsCoercion.truthy(v)).lw() else OpenUIValue.Num(-JsCoercion.toNumber(v)).lw()
        }
        is AstNode.Ternary -> if (JsCoercion.truthy(evaluate(node.cond, false, scope, depth + 1, s)))
            evaluate(node.then, false, scope, depth + 1, s) else evaluate(node.otherwise, false, scope, depth + 1, s)
        is AstNode.Member -> member(node, scope, depth, s)
        is AstNode.Index -> index(node, scope, depth, s)
        is AstNode.Assign -> ReactiveAssign(node.target, node.value).lw()
        is AstNode.Value -> node.value.lw()
    }

    /** `Object.fromEntries`; a `__proto__` key is evaluated and dropped (own properties only). */
    private fun obj(node: AstNode.Obj, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val b = LoweredObjectBuilder(node.keyArray.size)
        for (i in node.keyArray.indices) {
            val v = evaluate(node.valueArray[i], false, scope, depth + 1, s)
            if (node.keyArray[i] != "__proto__") b.set(node.keyArray[i], v)
        }
        return b.build()
    }

    private fun binary(node: AstNode.BinOp, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val l = evaluate(node.left, false, scope, depth + 1, s)
        if (node.op == BinaryOperator.And) return if (JsCoercion.truthy(l)) evaluate(node.right, false, scope, depth + 1, s) else l
        if (node.op == BinaryOperator.Or) return if (JsCoercion.truthy(l)) l else evaluate(node.right, false, scope, depth + 1, s)
        val r = evaluate(node.right, false, scope, depth + 1, s)
        val v = binaryValue(node.op, l, r)
        if (v is OpenUIValue.Str) s.built(v.value)
        return v.lw()
    }

    private fun binaryValue(op: BinaryOperator, l: Lowered, r: Lowered): OpenUIValue {
        return when (op) {
            BinaryOperator.Add -> if (l.pv is OpenUIValue.Str || r.pv is OpenUIValue.Str)
                OpenUIValue.Str(concatBounded(JsCoercion.stringOrEmpty(l), JsCoercion.stringOrEmpty(r)))
                else OpenUIValue.Num(JsCoercion.toNumber(l) + JsCoercion.toNumber(r))
            BinaryOperator.Sub -> OpenUIValue.Num(JsCoercion.toNumber(l) - JsCoercion.toNumber(r))
            BinaryOperator.Mul -> OpenUIValue.Num(JsCoercion.toNumber(l) * JsCoercion.toNumber(r))
            BinaryOperator.Div -> { val d = JsCoercion.toNumber(r); if (d == 0.0) OpenUIValue.ZERO else OpenUIValue.Num(JsCoercion.toNumber(l) / d) }
            BinaryOperator.Mod -> { val d = JsCoercion.toNumber(r); if (d == 0.0) OpenUIValue.ZERO else OpenUIValue.Num(JsCoercion.toNumber(l) % d) }
            BinaryOperator.Eq -> OpenUIValue.of(JsCoercion.looseEquals(l, r))
            BinaryOperator.Ne -> OpenUIValue.of(!JsCoercion.looseEquals(l, r))
            BinaryOperator.Gt -> OpenUIValue.of(JsCoercion.toNumber(l) > JsCoercion.toNumber(r))
            BinaryOperator.Lt -> OpenUIValue.of(JsCoercion.toNumber(l) < JsCoercion.toNumber(r))
            BinaryOperator.Ge -> OpenUIValue.of(JsCoercion.toNumber(l) >= JsCoercion.toNumber(r))
            BinaryOperator.Le -> OpenUIValue.of(JsCoercion.toNumber(l) <= JsCoercion.toNumber(r))
            BinaryOperator.And, BinaryOperator.Or -> OpenUIValue.NULL
        }
    }

    /** Member access: own fields only; an array plucks the field from each item (`length` is its count). */
    private fun member(node: AstNode.Member, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val obj = evaluate(node.obj, false, scope, depth + 1, s)
        if (JsCoercion.isNullish(obj)) return Lowered.NULL
        if (JsCoercion.isArray(obj)) {
            val n = JsCoercion.arrayLength(obj)
            if (node.field == "length") return OpenUIValue.Num(n.toDouble()).lw()
            s.work(n)
            return Values.array(Array(n) {
                val item = JsCoercion.arrayItem(obj, it)
                val v = if (JsCoercion.isNullish(item)) null else OwnProperties.get(item, node.field)
                if (v == null || JsCoercion.isNullish(v)) Lowered.NULL else v
            })
        }
        return OwnProperties.get(obj, node.field) ?: Lowered.UNDEFINED
    }

    private fun index(node: AstNode.Index, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val obj = evaluate(node.obj, false, scope, depth + 1, s)
        val idx = evaluate(node.index, false, scope, depth + 1, s)
        if (JsCoercion.isNullish(obj) || JsCoercion.isNullish(idx)) return Lowered.NULL
        val key = if (JsCoercion.isArray(obj)) JsCoercion.numToStr(JsCoercion.toNumber(idx)) else JsCoercion.toJsString(idx)
        return OwnProperties.get(obj, key) ?: Lowered.UNDEFINED
    }

    /**
     * lang-core evaluator.ts: substituteRef. Replaces `Ref(varName)` with the item, keeping identity:
     * an unchanged node is returned as is, each node is visited once per call (`memo`), and a changed
     * shared node stays shared. On the budget.
     */
    fun substituteRef(node: AstNode, varName: String, value: AstNode, memo: java.util.IdentityHashMap<AstNode, AstNode>, depth: Int, s: EvalScratch): AstNode {
        if (node.height == 0) return if (node is AstNode.Ref && node.name == varName) value else node
        memo[node]?.let { return it }
        s.work(1)
        if (depth >= NESTING_LIMIT) { s.depthLimit(); return AstNode.NULL }
        val out = substitute(node, varName, value, memo, depth, s)
        memo[node] = out
        return out
    }

    private fun sub(n: AstNode, v: String, value: AstNode, memo: java.util.IdentityHashMap<AstNode, AstNode>, depth: Int, s: EvalScratch) =
        substituteRef(n, v, value, memo, depth + 1, s)

    private fun subAll(nodes: Array<AstNode>, v: String, value: AstNode, memo: java.util.IdentityHashMap<AstNode, AstNode>, depth: Int, s: EvalScratch): Array<AstNode> {
        var out: Array<AstNode>? = null
        for (i in nodes.indices) {
            val next = sub(nodes[i], v, value, memo, depth, s)
            if (next !== nodes[i] && out == null) out = nodes.copyOf()
            if (out != null) out[i] = next
        }
        return out ?: nodes
    }

    private fun substitute(node: AstNode, v: String, value: AstNode, memo: java.util.IdentityHashMap<AstNode, AstNode>, depth: Int, s: EvalScratch): AstNode {
        val sh = node.shared
        return when (node) {
            is AstNode.Member -> {
                val o = sub(node.obj, v, value, memo, depth, s)
                if (o is AstNode.Obj) {
                    // A literal object: inline the member (lang-core evaluator.ts:489-493).
                    for (i in o.keyArray.indices) if (o.keyArray[i] == node.field) return o.valueArray[i]
                }
                if (o === node.obj) node else AstNode.Member(o, node.field, sh)
            }
            is AstNode.Index -> {
                val o = sub(node.obj, v, value, memo, depth, s)
                val i = sub(node.index, v, value, memo, depth, s)
                if (o === node.obj && i === node.index) node else AstNode.Index(o, i, sh)
            }
            is AstNode.BinOp -> {
                val l = sub(node.left, v, value, memo, depth, s)
                val r = sub(node.right, v, value, memo, depth, s)
                if (l === node.left && r === node.right) node else AstNode.BinOp(node.op, l, r, sh)
            }
            is AstNode.UnaryOp -> { val o = sub(node.operand, v, value, memo, depth, s); if (o === node.operand) node else AstNode.UnaryOp(node.op, o, sh) }
            is AstNode.Ternary -> {
                val c = sub(node.cond, v, value, memo, depth, s)
                val t = sub(node.then, v, value, memo, depth, s)
                val e = sub(node.otherwise, v, value, memo, depth, s)
                if (c === node.cond && t === node.then && e === node.otherwise) node else AstNode.Ternary(c, t, e, sh)
            }
            is AstNode.Arr -> { val els = subAll(node.elArray, v, value, memo, depth, s); if (els === node.elArray) node else AstNode.Arr(els, sh) }
            is AstNode.Obj -> { val vals = subAll(node.valueArray, v, value, memo, depth, s); if (vals === node.valueArray) node else AstNode.Obj(node.keyArray, vals, sh) }
            is AstNode.Comp -> {
                val args = subAll(node.argArray, v, value, memo, depth, s)
                val mv = node.mappedValues
                val mapped = if (mv == null) null else subAll(mv, v, value, memo, depth, s)
                if (args === node.argArray && mapped === mv) node
                else AstNode.Comp(node.name, args, node.mappedKeys, mapped, node.isFunctionCall, node.componentId, sh)
            }
            is AstNode.Assign -> { val x = sub(node.value, v, value, memo, depth, s); if (x === node.value) node else AstNode.Assign(node.target, x, sh) }
            is AstNode.Str, is AstNode.Num, is AstNode.Bool, is AstNode.Null, is AstNode.Ref, is AstNode.Ph, is AstNode.StateRef, is AstNode.RuntimeRef, is AstNode.Value -> node
        }
    }

    /** Public finalization: a dynamic container becomes a [OpenUIValue]; a left-over expression becomes AST data. */
    fun finalize(v: Lowered, depth: Int): OpenUIValue {
        if (v is Lowered.Value) return v.pv
        if (depth >= NESTING_LIMIT) return OpenUIValue.NULL
        return when (v) {
            is Lowered.Value -> v.pv
            is Lowered.Expr -> AstData.toData(v.ast)
            is LArr -> OpenUIArray(Array(v.items.size) { finalize(v.items[it], depth + 1) }, false)
            is LObj -> OpenUIObject(v.keys, Array(v.values.size) { finalize(v.values[it], depth + 1) }, false)
            is LElement -> OpenUIElement(v.typeName, OpenUIObject(v.props.keys, Array(v.props.values.size) { finalize(v.props.values[it], depth + 1) }, false),
                v.statementId, v.componentId, v.partial, true)
        }
    }
}

/** lang-core evaluator.ts: the `Comp` case, action plans, functions and `@Each`. */
internal object EvaluatorCalls {
    fun comp(node: AstNode.Comp, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val name = node.name
        if (Builtins.isBuiltinFunction(name)) {
            if (name == "Each") return each(node.argArray, sc, scope, depth, s)
            return Builtins.call(name, evaluateArgs(node, Builtins.CALLS[name]!!.params, scope, depth, s), s, depth)
        }
        if (Builtins.isStep(name)) return actionCall(node, scope, depth, s)
        val fnSchema = s.library.functionSchemas?.get(name)
        if (fnSchema != null) return callFunction(name, fnSchema, node, scope, depth, s)
        val actSchema = s.library.actionSchemas?.get(name)
        if (actSchema != null) return customAction(name, actSchema, node, scope, depth, s)
        if (node.mappedKeys != null) return element(node, sc, scope, depth, s)
        return Lowered.NULL
    }

    /** lang-core evaluator.ts: evaluateArgs. Args by name: the parser's mappedProps, else named here. */
    fun evaluateArgs(node: AstNode.Comp, params: List<ParamDef>, scope: Scope, depth: Int, s: EvalScratch): LoweredObjectBuilder {
        val keys = node.mappedKeys
        val values = node.mappedValues
        val args = LoweredObjectBuilder(params.size)
        if (keys != null && values != null) {
            for (i in keys.indices) args.set(keys[i], Evaluator.evaluate(values[i], false, scope, depth + 1, s))
        } else {
            var i = 0
            while (i < params.size && i < node.argArray.size) {
                args.set(params[i].name, Evaluator.evaluate(node.argArray[i], false, scope, depth + 1, s))
                i++
            }
        }
        return args
    }

    private fun requiredOf(params: OpenUIValue?): List<String> =
        ((params as? OpenUIObject)?.get("required") as? OpenUIArray)?.array?.mapNotNull { (it as? OpenUIValue.Str)?.value } ?: emptyList()

    /** lang-core evaluator.ts: callArgs. An explicit null for an optional param is omitted, so its default applies. */
    private fun callArgs(node: AstNode.Comp, params: OpenUIValue?, scope: Scope, depth: Int, s: EvalScratch): LoweredObjectBuilder {
        val props = (params as? OpenUIObject)?.get("properties") as? OpenUIObject
        val names = props?.keyArray?.map { ParamDef(it, false, null, null) } ?: emptyList()
        val args = evaluateArgs(node, names, scope, depth, s)
        val required = requiredOf(params)
        for (key in ArrayList(args.keys)) {
            val v = args.get(key)
            val p = v?.pv
            if (p is OpenUIValue.Null && !p.isAbsent && !required.contains(key)) args.remove(key)
        }
        return args
    }

    /** lang-core evaluator.ts: missesRequired. */
    private fun missesRequired(args: LoweredObjectBuilder, params: OpenUIValue?): Boolean {
        val props = (params as? OpenUIObject)?.get("properties") as? OpenUIObject
        return requiredOf(params).any { key ->
            val v = args.get(key)
            (v == null || JsCoercion.isNullish(v)) && ParserSchema.schemaDefault(props?.get(key)) == null
        }
    }

    /** Collects `checkValue` issues (lang-core: a fresh `{errors: [], partial: false}` context). */
    private class Collector : IssueSink() {
        override val partial: Boolean get() = false
        override val cat: ParamMap? get() = null
        val messages = ArrayList<String>()
        override fun emit(component: String, path: String, code: OpenUIErrorCode, message: String, severity: OpenUIErrorSeverity?) {
            messages.add(message)
        }
    }

    /** lang-core evaluator.ts: checkValue. Reports `@Name: message`; strict: any error gives INVALID. */
    private fun checkValue(value: Lowered, schema: OpenUIValue?, name: String, path: String, strict: Boolean, depth: Int, s: EvalScratch): Checked {
        val c = Collector()
        val checked = SchemaValidation.validate(value, schema, name, path, c, depth)
        for (m in c.messages) s.reportRaw("@$name: $m")
        return if (strict && c.messages.isNotEmpty()) Invalid else checked
    }

    /** lang-core evaluator.ts: callFunction. */
    private fun callFunction(name: String, def: OpenUIValue, node: AstNode.Comp, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val params = (def as? OpenUIObject)?.get("params")
        val raw = callArgs(node, params, scope, depth, s)
        if (missesRequired(raw, params)) return Lowered.NULL
        val args = when (val c = checkValue(raw.build(), params, name, "", false, depth, s)) {
            is Lowered -> c
            is Invalid -> return Lowered.NULL
        }
        val impl = s.library.functions[name]
        if (impl == null) {
            s.reportRaw("@$name: no implementation registered")
            return Lowered.NULL
        }
        val finalArgs = Evaluator.finalize(args, depth)
        val result: OpenUIValue = try {
            impl.call(finalArgs as? OpenUIObject ?: OpenUIObject.Empty)
        } catch (e: Throwable) {
            // Any throw, an Error too (`TODO()`, a StackOverflowError), as lang-core's catch; the VM's own failures propagate.
            if (e is VirtualMachineError && e !is StackOverflowError) throw e
            // The message's first line: a decoder's message goes on with the input it read (kotlinx.serialization
            // `JSON input: ...`, Jackson `at [Source: ...]`), which is no reason and may hold the app's data.
            val reason = e.message?.lineSequence()?.map { it.trim() }?.firstOrNull { it.isNotEmpty() } ?: e.toString()
            s.reportRaw("@$name threw: $reason")
            return Lowered.NULL
        }
        val returns = (def as? OpenUIObject)?.get("returns")
        if (returns == null || !JsCoercion.truthy(returns)) return result.lw()
        return when (val checked = checkValue(result.lw(), returns, name, "/returns", false, depth, s)) {
            is Invalid -> Lowered.NULL
            is Lowered -> if (JsCoercion.isNullish(checked)) Lowered.NULL else checked
        }
    }

    /** A library action: a one-step plan; any invalid arg gives an empty plan, a no-op. */
    private fun customAction(name: String, def: OpenUIValue, node: AstNode.Comp, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val params = (def as? OpenUIObject)?.get("params")
        val args = callArgs(node, params, scope, depth, s)
        if (missesRequired(args, params)) return OpenUIActionPlanValue.EMPTY.lw()
        val checked = when (val c = checkValue(args.build(), params, name, "", true, depth, s)) {
            is Lowered -> c
            is Invalid -> return OpenUIActionPlanValue.EMPTY.lw()
        }
        val p = Evaluator.finalize(checked, depth) as? OpenUIObject ?: OpenUIObject.Empty
        return OpenUIActionPlanValue(arrayOf(ActionStep.Custom(name, p))).lw()
    }

    /** lang-core evaluator.ts: the mappedProps case, an element evaluated inline (dynamic). */
    private fun element(node: AstNode.Comp, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val keys = node.mappedKeys!!
        val values = node.mappedValues!!
        val props = LoweredObjectBuilder(keys.size)
        for (i in keys.indices) {
            val key = keys[i]
            val v = values[i]
            if (v is AstNode.StateRef && sc && s.library.isBindable(node.name, key)) props.set(key, ReactiveAssign(v.name, VALUE_REF).lw())
            else if (v is AstNode.StateRef) props.set(key, if (sc) s.getState(v.name) else v.lw())
            else props.set(key, Evaluator.evaluate(v, sc, scope, depth + 1, s))
        }
        if (sc) {
            for (i in 0 until props.size) {
                val v = props.values[i]
                if (Values.isElement(v)) props.values[i] = EvaluateProp.elementInline(v, scope, depth + 1, s)
                else if (JsCoercion.isArray(v)) {
                    val n = JsCoercion.arrayLength(v)
                    props.values[i] = Values.array(Array(n) {
                        val item = JsCoercion.arrayItem(v, it)
                        if (Values.isElement(item)) EvaluateProp.elementInline(item, scope, depth + 1, s) else item
                    })
                }
            }
        }
        return props.buildElement(node.name, null, node.componentId, false)
    }

    val VALUE_REF: AstNode = AstNode.StateRef("\$value")

    /** lang-core evaluator.ts: evaluateLazyBuiltin (`@Each`). */
    private fun each(args: Array<AstNode>, sc: Boolean, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        if (args.size < 3) return OpenUIArray.EMPTY.lw()
        val arr = Evaluator.evaluate(args[0], false, scope, depth + 1, s)
        if (!JsCoercion.isArray(arr)) return OpenUIArray.EMPTY.lw()
        val varArg = args[1]
        val varName = when (varArg) {
            is AstNode.Ref -> varArg.name
            is AstNode.Str -> varArg.value
            else -> null
        }
        if (varName.isNullOrEmpty()) return OpenUIArray.EMPTY.lw()
        val template = args[2]
        val n = JsCoercion.arrayLength(arr)
        val out = ArrayList<Lowered>(n)
        for (i in 0 until n) {
            val item = JsCoercion.arrayItem(arr, i)
            val substituted = Evaluator.substituteRef(template, varName, AstNode.Value(Evaluator.finalize(item, depth + 1)),
                java.util.IdentityHashMap(), depth + 1, s)
            val child = Scope(scope, varName, item)
            val r = Evaluator.evaluate(substituted, sc, child, depth + 1, s)
            out.add(if (sc && Values.isElement(r)) EvaluateProp.elementInline(r, child, depth + 1, s) else r)
        }
        return Values.array(out)
    }

    /** lang-core evaluator.ts: evaluateActionCall. A step call is a one-step plan, an invalid one empty; Action([...]) flattens. */
    private fun actionCall(node: AstNode.Comp, scope: Scope, depth: Int, s: EvalScratch): Lowered {
        val name = node.name
        val args = node.argArray
        if (name == "Action") {
            val list = if (args.isNotEmpty()) Evaluator.evaluate(args[0], false, scope, depth + 1, s) else OpenUIArray.EMPTY.lw()
            return Plans.flatten(list, depth).lw()
        }
        val step: ActionStep? = when (name) {
            "ToAssistant" -> {
                val a = evaluateArgs(node, Builtins.CALLS[name]!!.params, scope, depth, s)
                val context = a.get("context")
                ActionStep.ContinueConversation(s.built(JsCoercion.stringOrEmpty(a.get("message") ?: Lowered.UNDEFINED)),
                    if (context == null || JsCoercion.isNullish(context)) null else Evaluator.finalize(context, depth + 1))
            }
            "OpenUrl" -> {
                val a = evaluateArgs(node, Builtins.CALLS[name]!!.params, scope, depth, s)
                ActionStep.OpenUrl(s.built(JsCoercion.stringOrEmpty(a.get("url") ?: Lowered.UNDEFINED)))
            }
            "Run" -> { val ref = args.getOrNull(0); if (ref is AstNode.RuntimeRef) ActionStep.Run(ref.name, ref.refType) else null }
            "Set" -> { val t = args.getOrNull(0); if (args.size < 2 || t !is AstNode.StateRef) null else ActionStep.SetState(t.name, args[1]) }
            "Reset" -> {
                val targets = args.filterIsInstance<AstNode.StateRef>().map { it.name }
                if (targets.isEmpty()) null else ActionStep.Reset(targets)
            }
            else -> null
        }
        return (if (step == null) OpenUIActionPlanValue.EMPTY else OpenUIActionPlanValue(arrayOf(step))).lw()
    }
}

/**
 * Action plans from program values (lang-core isActionPlan, flattenPlans, ownSteps). Only program
 * values follow lang-core's shape rules; host values are inert data.
 */
internal object Plans {
    /** A program object whose own `steps` is an array: lang-core treats it as a plan. */
    fun isProgramPlan(v: Lowered): Boolean = when (v) {
        is LObj -> { val i = v.indexOf("steps"); i >= 0 && JsCoercion.isArray(v.values[i]) }
        is Lowered.Value -> when (val p = v.pv) {
            is OpenUIActionPlanValue -> true
            is OpenUIObject -> !p.isHost && p["steps"].let { it != null && JsCoercion.isArray(it) }
            is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is OpenUIArray, is OpenUIElement, is ReactiveAssign -> false
        }
        is Lowered.Expr, is LArr, is LElement -> false
    }

    /** A program object whose only field is `steps`: the shape converted to a typed plan. */
    private fun isOwnPlan(v: Lowered): Boolean = when (v) {
        is LObj -> v.keys.size == 1
        is Lowered.Value -> (v.pv as? OpenUIObject)?.let { !it.isHost && it.size == 1 } == true
        is Lowered.Expr, is LArr, is LElement -> false
    }

    /** A program object (not host data). */
    private fun isProgramObject(v: Lowered): Boolean = when (v) {
        is LObj -> true
        is Lowered.Value -> (v.pv as? OpenUIObject)?.isHost == false
        is Lowered.Expr, is LArr, is LElement -> false
    }

    /** A custom step read from program data: no real call made it (`ownSteps` drops it). */
    private fun isForgedCustomStep(v: Lowered): Boolean =
        isProgramObject(v) && str(OwnProperties.get(v, "type")) == "custom_action"

    /**
     * lang-core ownSteps: a plan read from data becomes a typed plan only in a plan's own shape, an
     * object whose only field is `steps`. An object with other fields stays data and keeps them
     * (lang-core `{ ...plan, steps }`), less forged custom steps, so a data model with a `steps` list
     * still decodes, as in swift-lang.
     */
    fun ownSteps(v: Lowered, depth: Int): Lowered {
        if (v.pv is OpenUIActionPlanValue || !isProgramPlan(v)) return v
        if (isOwnPlan(v)) return toPlan(v, depth).lw()
        val steps = OwnProperties.get(v, "steps")!!
        val n = JsCoercion.arrayLength(steps)
        var forged = false
        val kept = ArrayList<Lowered>(n)
        for (i in 0 until n) {
            val item = JsCoercion.arrayItem(steps, i)
            if (isForgedCustomStep(item)) forged = true else kept.add(item)
        }
        if (!forged) return v
        val keys = OwnProperties.keys(v)
        val b = LoweredObjectBuilder(keys.size)
        for (k in keys) b.set(k, if (k == "steps") Values.array(kept) else OwnProperties.get(v, k)!!)
        return b.build()
    }

    /** A plan-shaped program value as a typed plan; custom steps read from data are dropped (ownSteps). */
    fun toPlan(v: Lowered, depth: Int): OpenUIActionPlanValue {
        val plan = v.pv as? OpenUIActionPlanValue
        if (plan != null) return plan
        val steps = OwnProperties.get(v, "steps")!!
        val out = ArrayList<ActionStep>()
        for (i in 0 until JsCoercion.arrayLength(steps)) step(JsCoercion.arrayItem(steps, i), depth)?.let { out.add(it) }
        return OpenUIActionPlanValue(out.toTypedArray())
    }

    /** A lowered value read as a JS string, or null. */
    private fun str(v: Lowered?): String? = (v?.pv as? OpenUIValue.Str)?.value

    /** A step object read from program data: a legacy typed step, nothing for a data custom step, else Unknown. */
    private fun step(v: Lowered, depth: Int): ActionStep? {
        if (Values.isElement(v)) return ActionStep.Unknown(Evaluator.finalize(v, depth + 1))
        val type = str(OwnProperties.get(v, "type"))
        if (type == "custom_action") return null
        if (type == "set") {
            val target = str(OwnProperties.get(v, "target"))
            val ast = OwnProperties.get(v, "valueAST")
            if (target != null && ast != null) return ActionStep.SetState(target, AstData.fromData(ast, depth + 1))
        }
        if (type == "reset") {
            val list = OwnProperties.get(v, "targets")
            if (list != null && JsCoercion.isArray(list)) {
                val n = JsCoercion.arrayLength(list)
                val names = ArrayList<String>(n)
                for (i in 0 until n) str(JsCoercion.arrayItem(list, i))?.let { names.add(it) }
                if (names.size == n) return ActionStep.Reset(names)
            }
        }
        if (type == "run") {
            val id = str(OwnProperties.get(v, "statementId"))
            val rt = str(OwnProperties.get(v, "refType"))
            if (id != null && (rt == "query" || rt == "mutation")) return ActionStep.Run(id, if (rt == "mutation") RefType.Mutation else RefType.Query)
        }
        if (type == "open_url") {
            val url = str(OwnProperties.get(v, "url"))
            if (url != null) return ActionStep.OpenUrl(url)
        }
        if (type == "continue_conversation") {
            val message = str(OwnProperties.get(v, "message"))
            val context = OwnProperties.get(v, "context")
            if (message != null) return ActionStep.ContinueConversation(message,
                if (context == null || JsCoercion.isNullish(context)) null else Evaluator.finalize(context, depth + 1))
        }
        return ActionStep.Unknown(Evaluator.finalize(v, depth + 1))
    }

    /** A program object (not host data) that carries a `type`: lang-core flattens it as a step. */
    private fun isProgramStepObject(v: Lowered): Boolean = when (v) {
        is LObj -> v.indexOf("type") >= 0
        is Lowered.Value -> { val p = v.pv; p is OpenUIObject && !p.isHost && p["type"] != null }
        is Lowered.Expr, is LArr, is LElement -> false
    }

    /** lang-core evaluator.ts: flattenPlans. Plans and program step objects; other values are dropped. */
    fun flatten(list: Lowered, depth: Int): OpenUIActionPlanValue {
        if (!JsCoercion.isArray(list)) return OpenUIActionPlanValue.EMPTY
        val out = ArrayList<ActionStep>()
        for (i in 0 until JsCoercion.arrayLength(list)) {
            val v = JsCoercion.arrayItem(list, i)
            if (isProgramPlan(v)) out.addAll(toPlan(v, depth).steps)
            else if (Values.isElement(v) || isProgramStepObject(v)) step(v, depth)?.let { out.add(it) }
        }
        return OpenUIActionPlanValue(out.toTypedArray())
    }
}
