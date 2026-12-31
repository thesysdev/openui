package com.openui.lang

/**
 * lang-core types.ts: MaterializeCtx, plus the per-pass statement memo.
 *
 * Memo contract (lang-core materialize.ts:56-84, plan §9.2-9.3):
 * - a clean result (it met no unresolved name and no cycle) is reused and replays nothing;
 * - a result that met a missing name (lang-core recomputes it at every use) is reused and replays
 *   exactly what that recomputation reports: its error range minus the spans of clean entries
 *   first computed inside it, and its unresolved names;
 * - a result that hit the depth limit is kept under (name, mode, entry depth) only; it replays by the
 *   rules above (nothing when it met no missing name), and the `depth-limit` error itself is
 *   reported once per statement, never replayed;
 * - a result that met a cycle depends on the path and is never kept;
 * - any reuse must fit the budget where it is placed.
 */
internal class MaterializeCtx(
    @JvmField val syms: Map<String, AstNode>,
    override val cat: ParamMap,
    override val partial: Boolean,
    @JvmField val unreached: MutableSet<String>?,
    private val enrich: EnrichErrors,
) : IssueSink() {
    @JvmField val errors = ArrayList<OpenUIError>()
    @JvmField val unres = ArrayList<String>()
    @JvmField val visited = HashSet<String>()
    @JvmField var currentStatementId: String? = null
    /** A state declaration whose own default text is being lowered: its unknown components are its own (§8.2). */
    @JvmField var ownStatementId: String? = null
    @JvmField val valueMemo = HashMap<String, Entry<Lowered>>()
    @JvmField val exprMemo = HashMap<String, Entry<AstNode>>()
    /** Depth-limited results by "name@depth", per mode. */
    @JvmField val valueLimited = HashMap<String, Entry<Lowered>>()
    @JvmField val exprLimited = HashMap<String, Entry<AstNode>>()
    @JvmField val frames = ArrayList<Frame>()
    /** The deepest call depth reached since the innermost statement began. */
    @JvmField var reached = 0
    /** Statements that already reported `depth-limit` in this parse (one error per statement, with its id). */
    @JvmField val depthReported = HashSet<String?>()

    class Entry<T : Any>(
        @JvmField val value: T,
        @JvmField val height: Int,
        @JvmField val clean: Boolean,
        @JvmField val limited: Boolean,
        @JvmField val errStart: Int,
        @JvmField val errEnd: Int,
        @JvmField val cleanSpans: IntArrayList?,
        @JvmField val unresStart: Int,
        @JvmField val unresEnd: Int,
    )

    /** One statement being lowered. */
    class Frame(@JvmField val errStart: Int, @JvmField val unresStart: Int) {
        @JvmField var cycle = false
        @JvmField var limited = false
        @JvmField var cleanSpans: IntArrayList? = null

        fun addSpan(start: Int, end: Int) {
            if (start == end) return
            val s = cleanSpans ?: IntArrayList(4).also { cleanSpans = it }
            s.add(start)
            s.add(end)
        }
    }

    override fun emit(component: String, path: String, code: OpenUIErrorCode, message: String, severity: OpenUIErrorSeverity?) {
        val sid = if (code == OpenUIErrorCode.UnknownComponent && ownStatementId != null) ownStatementId else currentStatementId
        errors.add(enrich.error(code, component, path, message, sid, severity))
    }

    /**
     * Lowering passed [NESTING_LIMIT]: the part is null, and the statement reports `depth-limit` once
     * per parse with its own id (shared decision across lang-core ports).
     */
    fun depthFailure(statementId: String?) {
        if (frames.isNotEmpty()) frames[frames.size - 1].limited = true
        if (!depthReported.add(statementId)) return
        errors.add(OpenUIError(OpenUIErrorSource.Parser, OpenUIErrorCode.DepthLimit, DEPTH_LIMIT_MESSAGE, statementId, "", null,
            hint = "Flatten the structure: nest fewer components, arrays or operators"))
    }

    /** Replay an entry that is not clean. */
    fun replay(e: Entry<*>) {
        val spans = e.cleanSpans
        var s = 0
        var i = e.errStart
        while (i < e.errEnd) {
            if (spans != null && s < spans.size && i == spans[s]) { i = spans[s + 1]; s += 2; continue }
            // A statement's depth-limit error is reported once, never replayed.
            if (errors[i].code != OpenUIErrorCode.DepthLimit) errors.add(errors[i])
            i++
        }
        for (j in e.unresStart until e.unresEnd) unres.add(unres[j])
    }
}

/** lang-core parser/materialize.ts. */
internal object Materialize {
    private val NO_SCOPE: Set<String> = emptySet()

    fun isRuntimeCall(name: String, ctx: MaterializeCtx): Boolean = ctx.cat.callDefs.containsKey(name) || Builtins.isReservedCall(name)

    private fun enter(ctx: MaterializeCtx, depth: Int) { if (depth > ctx.reached) ctx.reached = depth }

    /** A statement's lowered expression, marked shared so evaluation memoizes it by identity. */
    private fun share(node: AstNode): AstNode = when (node) {
        is AstNode.Comp -> AstNode.Comp(node.name, node.argArray, node.mappedKeys, node.mappedValues, node.isFunctionCall, node.componentId, true)
        is AstNode.Arr -> AstNode.Arr(node.elArray, true)
        is AstNode.Obj -> AstNode.Obj(node.keyArray, node.valueArray, true)
        is AstNode.BinOp -> AstNode.BinOp(node.op, node.left, node.right, true)
        is AstNode.UnaryOp -> AstNode.UnaryOp(node.op, node.operand, true)
        is AstNode.Ternary -> AstNode.Ternary(node.cond, node.then, node.otherwise, true)
        is AstNode.Member -> AstNode.Member(node.obj, node.field, true)
        is AstNode.Index -> AstNode.Index(node.obj, node.index, true)
        is AstNode.Assign -> AstNode.Assign(node.target, node.value, true)
        is AstNode.Str, is AstNode.Num, is AstNode.Bool, is AstNode.Null, is AstNode.Ref, is AstNode.Ph, is AstNode.StateRef, is AstNode.RuntimeRef, is AstNode.Value -> node
    }

    /**
     * lang-core materialize.ts: resolveRef. Inline from the symbol table, detect cycles, RuntimeRef for
     * Query/Mutation. The hop is one budget unit. Memoized per the contract on [MaterializeCtx].
     */
    fun <T : Any> resolveRef(name: String, ctx: MaterializeCtx, mode: RefMode<T>, depth: Int): T {
        val target = ctx.syms[name]
        if (target == null || ctx.visited.contains(name)) {
            if (target != null && ctx.frames.isNotEmpty()) ctx.frames[ctx.frames.size - 1].cycle = true
            ctx.unres.add(name)
            return mode.missing(name)
        }
        ctx.unreached?.remove(name)
        if (target is AstNode.Comp && Builtins.isReservedCall(target.name)) {
            return mode.runtimeRef(AstNode.RuntimeRef(name, if (target.name == "Mutation") RefType.Mutation else RefType.Query))
        }
        if (depth >= NESTING_LIMIT) {
            ctx.depthFailure(ctx.currentStatementId)
            return mode.cut()
        }
        val hit = mode.memo(ctx)[name] ?: mode.limited(ctx)["$name@$depth"]
        if (hit != null) return reuse(hit, ctx, mode, depth)
        return compute(name, target, ctx, mode, depth)
    }

    /** How a statement reference lowers: inside an expression (an AST) or as a value. */
    internal abstract class RefMode<T : Any> {
        abstract fun missing(name: String): T
        abstract fun runtimeRef(ref: AstNode.RuntimeRef): T
        abstract fun cut(): T
        abstract fun lower(name: String, target: AstNode, ctx: MaterializeCtx, depth: Int): T
        abstract fun memo(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<T>>
        abstract fun limited(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<T>>
    }

    /** Expression mode: an unresolved name stays a placeholder; the statement's AST is shared. */
    val EXPR: RefMode<AstNode> = object : RefMode<AstNode>() {
        override fun missing(name: String): AstNode = AstNode.Ph(name)
        override fun runtimeRef(ref: AstNode.RuntimeRef): AstNode = ref
        override fun cut(): AstNode = AstNode.NULL
        override fun lower(name: String, target: AstNode, ctx: MaterializeCtx, depth: Int): AstNode = share(materializeExpr(target, ctx, NO_SCOPE, depth + 1))
        override fun memo(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<AstNode>> = ctx.exprMemo
        override fun limited(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<AstNode>> = ctx.exprLimited
    }

    /** Value mode: an unresolved name is null; an element is tagged with the statement it came from. */
    val VALUE: RefMode<Lowered> = object : RefMode<Lowered>() {
        override fun missing(name: String): Lowered = Lowered.NULL
        override fun runtimeRef(ref: AstNode.RuntimeRef): Lowered = ref.lw()
        override fun cut(): Lowered = Lowered.NULL
        override fun lower(name: String, target: AstNode, ctx: MaterializeCtx, depth: Int): Lowered = tagged(materializeValue(target, ctx, depth + 1, name), name)
        override fun memo(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<Lowered>> = ctx.valueMemo
        override fun limited(ctx: MaterializeCtx): HashMap<String, MaterializeCtx.Entry<Lowered>> = ctx.valueLimited
    }

    private fun <T : Any> reuse(hit: MaterializeCtx.Entry<T>, ctx: MaterializeCtx, mode: RefMode<T>, depth: Int): T {
        if (!hit.limited && !fits(depth, hit.height)) {
            ctx.depthFailure(ctx.currentStatementId)
            return mode.cut()
        }
        if (!hit.clean) ctx.replay(hit)
        if (hit.limited && ctx.frames.isNotEmpty()) ctx.frames[ctx.frames.size - 1].limited = true
        val reach = depth + hit.height - 1
        if (reach > ctx.reached) ctx.reached = reach
        return hit.value
    }

    private fun <T : Any> compute(name: String, target: AstNode, ctx: MaterializeCtx, mode: RefMode<T>, depth: Int): T {
        val frame = MaterializeCtx.Frame(ctx.errors.size, ctx.unres.size)
        ctx.frames.add(frame)
        ctx.visited.add(name)
        val prevStatement = ctx.currentStatementId
        val prevOwn = ctx.ownStatementId
        ctx.currentStatementId = name
        ctx.ownStatementId = null
        val reachedBefore = ctx.reached
        ctx.reached = depth
        val result: T = mode.lower(name, target, ctx, depth)
        ctx.currentStatementId = prevStatement
        ctx.ownStatementId = prevOwn
        ctx.visited.remove(name)
        ctx.frames.removeAt(ctx.frames.size - 1)
        val height = ctx.reached - depth + 1
        if (reachedBefore > ctx.reached) ctx.reached = reachedBefore
        // Replay contract: clean means lang-core would keep it (no unresolved name, no cycle). The depth
        // limit is native; it changes only the cache key (entry depth), never what a reuse replays.
        val clean = ctx.unres.size == frame.unresStart && !frame.cycle
        if (!frame.cycle) {
            val entry = MaterializeCtx.Entry(result, height, clean, frame.limited, frame.errStart, ctx.errors.size,
                if (clean) null else frame.cleanSpans, frame.unresStart, ctx.unres.size)
            if (frame.limited) mode.limited(ctx)["$name@$depth"] = entry else mode.memo(ctx)[name] = entry
        }
        if (ctx.frames.isNotEmpty()) {
            val parent = ctx.frames[ctx.frames.size - 1]
            if (frame.cycle) parent.cycle = true
            if (frame.limited) parent.limited = true
            if (clean) parent.addSpan(frame.errStart, ctx.errors.size)
            else {
                val spans = frame.cleanSpans
                if (spans != null) { var i = 0; while (i < spans.size) { parent.addSpan(spans[i], spans[i + 1]); i += 2 } }
            }
        }
        return result
    }

    /** lang-core materialize.ts: withStatementId, for an element reached through an alias. */
    private fun tagged(value: Lowered, name: String): Lowered = when (value) {
        is LElement -> value.withStatementId(name)
        is Lowered.Value -> (value.pv as? OpenUIElement)?.withStatementId(name)?.lw() ?: value
        is Lowered.Expr, is LArr, is LObj -> value
    }

    /** lang-core materialize.ts: nameArgs. */
    fun nameArgs(args: Array<AstNode>, params: List<ParamDef>): LinkedHashMap<String, AstNode> {
        val named = LinkedHashMap<String, AstNode>()
        var i = 0
        while (i < params.size && i < args.size) { named[params[i].name] = args[i]; i++ }
        return named
    }

    /** lang-core materialize.ts: mapCallArgs. Null when the call is invalid. */
    private fun mapCallArgs(name: String, args: Array<AstNode>, def: CallDef, ctx: MaterializeCtx, depth: Int): LinkedHashMap<String, AstNode>? {
        val params = def.params
        if (args.size > params.size) SchemaValidation.excessArgs(ctx, name, params.size, args.size)
        val mapped = nameArgs(args, params)
        var invalid = false
        val errorsBefore = ctx.errors.size
        for (p in params) {
            val arg = mapped[p.name]
            val lit: OpenUIValue = if (arg != null) (Ast.literalValue(arg, depth + 1) ?: continue) else OpenUIValue.UNDEFINED
            if (lit is OpenUIValue.Null) {
                if (!p.required || p.defaultValue != null) continue
                val sig = SchemaValidation.paramsSignature(name, params)
                if (arg != null) SchemaValidation.nullRequired(ctx, name, "/${p.name}", sig)
                else SchemaValidation.missingRequired(ctx, name, "/${p.name}", sig)
                invalid = true
                continue
            }
            val checked = SchemaValidation.validate(lit.lw(), p.schema, name, "/${p.name}", ctx, depth + 1)
            val next: Checked = if (checked is Invalid) SchemaValidation.resolveInvalid(p.required, p.defaultValue) else checked
            when (next) {
                is Invalid -> invalid = true
                is Lowered -> {
                    // A static literal stays static through validation: replace it only when it changed.
                    val value = next.pv
                    if (SchemaValidation.isUndefined(next)) mapped.remove(p.name)
                    else if (value != null && value !== lit) mapped[p.name] = Ast.toLiteralAst(value)
                }
            }
        }
        if (def.kind == CallDef.Kind.Action && ctx.errors.size > errorsBefore) invalid = true
        return if (invalid) null else mapped
    }

    private fun comp(node: AstNode.Comp, args: Array<AstNode>, mapped: Map<String, AstNode>?): AstNode.Comp =
        AstNode.Comp(node.name, args, mapped?.keys?.toTypedArray(), mapped?.values?.toTypedArray(), node.isFunctionCall, node.componentId, false)

    /** lang-core materialize.ts: materializeCall. Args are lowered by the caller (`args`). */
    private fun materializeCall(node: AstNode.Comp, args: Array<AstNode>, ctx: MaterializeCtx, depth: Int): AstNode {
        val def = ctx.cat.callDefs[node.name]
        if (def == null || def.lazy) return AstNode.Comp(node.name, args, node.mappedKeys, node.mappedValues, node.isFunctionCall, node.componentId, false)
        val mapped = if (def.builtin) nameArgs(args, def.params) else mapCallArgs(node.name, args, def, ctx, depth)
        if (mapped != null) return comp(node, args, mapped)
        return if (def.kind == CallDef.Kind.Action) AstNode.Comp("Action", arrayOf(AstNode.Arr(AstNode.EMPTY_ARGS, false)), null, null, false, null, false)
        else AstNode.NULL
    }

    /** lang-core materialize.ts: materializeLazyBuiltin (`@Each`): the loop variable is in scope in the template. */
    private fun materializeLazy(node: AstNode.Comp, ctx: MaterializeCtx, scoped: Set<String>, depth: Int): AstNode? {
        val def = ctx.cat.callDefs[node.name]
        if (def == null || def.kind != CallDef.Kind.Function || !def.lazy || node.argArray.size < 3) return null
        val varArg = node.argArray[1]
        val varName = when (varArg) {
            is AstNode.Ref -> varArg.name
            is AstNode.Str -> varArg.value
            else -> null
        }
        if (varName.isNullOrEmpty()) return null
        val next = HashSet(scoped)
        next.add(varName)
        val args = Array(node.argArray.size) { i ->
            if (i == 1) node.argArray[i]
            else materializeExpr(node.argArray[i], ctx, if (i == 0) scoped else next, depth + 1)
        }
        return AstNode.Comp(node.name, args, node.mappedKeys, node.mappedValues, node.isFunctionCall, node.componentId, false)
    }

    private fun lowerArgs(node: AstNode.Comp, ctx: MaterializeCtx, scoped: Set<String>, depth: Int): Array<AstNode> =
        Array(node.argArray.size) { materializeExpr(node.argArray[it], ctx, scoped, depth + 1) }

    /** lang-core materialize.ts: materializeExpr (materializeExprInternal), on the budget. */
    fun materializeExpr(node: AstNode, ctx: MaterializeCtx, scoped: Set<String>, depth: Int): AstNode {
        if (depth >= NESTING_LIMIT) { ctx.depthFailure(ctx.currentStatementId); return AstNode.NULL }
        enter(ctx, depth)
        return when (node) {
            is AstNode.Ref -> if (scoped.contains(node.name)) node else resolveRef(node.name, ctx, EXPR, depth)
            is AstNode.Comp -> exprComp(node, ctx, scoped, depth)
            is AstNode.Arr -> AstNode.Arr(Array(node.elArray.size) { materializeExpr(node.elArray[it], ctx, scoped, depth + 1) }, false)
            is AstNode.Obj -> AstNode.Obj(node.keyArray, Array(node.valueArray.size) { materializeExpr(node.valueArray[it], ctx, scoped, depth + 1) }, false)
            is AstNode.BinOp -> AstNode.BinOp(node.op, materializeExpr(node.left, ctx, scoped, depth + 1), materializeExpr(node.right, ctx, scoped, depth + 1), false)
            is AstNode.UnaryOp -> AstNode.UnaryOp(node.op, materializeExpr(node.operand, ctx, scoped, depth + 1), false)
            is AstNode.Ternary -> AstNode.Ternary(materializeExpr(node.cond, ctx, scoped, depth + 1),
                materializeExpr(node.then, ctx, scoped, depth + 1), materializeExpr(node.otherwise, ctx, scoped, depth + 1), false)
            is AstNode.Member -> AstNode.Member(materializeExpr(node.obj, ctx, scoped, depth + 1), node.field, false)
            is AstNode.Index -> AstNode.Index(materializeExpr(node.obj, ctx, scoped, depth + 1), materializeExpr(node.index, ctx, scoped, depth + 1), false)
            is AstNode.Assign -> AstNode.Assign(node.target, materializeExpr(node.value, ctx, scoped, depth + 1), false)
            is AstNode.Ph, is AstNode.Str, is AstNode.Num, is AstNode.Bool, is AstNode.Null, is AstNode.StateRef,
            is AstNode.RuntimeRef, is AstNode.Value -> node
        }
    }

    private fun exprComp(node: AstNode.Comp, ctx: MaterializeCtx, scoped: Set<String>, depth: Int): AstNode {
        if (node.isFunctionCall && !isRuntimeCall(node.name, ctx)) {
            SchemaValidation.unknownFunction(ctx, node.name)
            return AstNode.NULL
        }
        materializeLazy(node, ctx, scoped, depth)?.let { return it }
        if (isRuntimeCall(node.name, ctx)) return materializeCall(node, lowerArgs(node, ctx, scoped, depth), ctx, depth)
        val args = lowerArgs(node, ctx, scoped, depth)
        val def = ctx.cat.components[node.name]
        if (def != null) {
            val mapped = LinkedHashMap<String, AstNode>()
            var i = 0
            while (i < def.size && i < args.size) { mapped[def[i].name] = args[i]; i++ }
            return comp(node, args, mapped)
        }
        SchemaValidation.unknownComponent(ctx, node.name)
        return AstNode.Comp(node.name, args, node.mappedKeys, node.mappedValues, node.isFunctionCall, node.componentId, false)
    }

    /**
     * lang-core materialize.ts: materializeValue, on the budget. Elements, plain values, AST for
     * runtime expressions, null for placeholders. `selfId` is the statement whose own call this is
     * (lang-core tags it afterwards with withStatementId).
     */
    fun materializeValue(node: AstNode, ctx: MaterializeCtx, depth: Int, selfId: String?): Lowered {
        if (depth >= NESTING_LIMIT) { ctx.depthFailure(ctx.currentStatementId); return Lowered.NULL }
        enter(ctx, depth)
        return when (node) {
            is AstNode.Ref -> resolveRef(node.name, ctx, VALUE, depth)
            is AstNode.Str -> node.pv.lw()
            is AstNode.Num -> node.pv.lw()
            is AstNode.Bool -> OpenUIValue.of(node.value).lw()
            is AstNode.Null, is AstNode.Ph -> Lowered.NULL
            is AstNode.Arr -> valueArray(node, ctx, depth)
            is AstNode.Obj -> valueObject(node, ctx, depth)
            is AstNode.Comp -> valueComp(node, ctx, depth, selfId)
            is AstNode.StateRef, is AstNode.RuntimeRef, is AstNode.BinOp, is AstNode.UnaryOp, is AstNode.Ternary,
            is AstNode.Member, is AstNode.Index, is AstNode.Assign -> materializeExpr(node, ctx, NO_SCOPE, depth).lw()
            is AstNode.Value -> node.value.lw()
        }
    }

    private fun valueArray(node: AstNode.Arr, ctx: MaterializeCtx, depth: Int): Lowered {
        val items = ArrayList<Lowered>(node.elArray.size)
        for (e in node.elArray) {
            if (e is AstNode.Ph) continue
            val v = materializeValue(e, ctx, depth + 1, null)
            val p = v.pv
            if (p is OpenUIValue.Null && !p.isAbsent && (e is AstNode.Comp || e is AstNode.Ref)) continue
            items.add(v)
        }
        return Values.array(items)
    }

    /**
     * An object literal. A `__proto__` key is lowered (its errors are reported) and dropped: it is never
     * an own key (lang-core sets the prototype here; own-property reads). A `{steps: [...]}`
     * literal stays dynamic, as lang-core evaluates it (containsDynamicValue).
     */
    private fun valueObject(node: AstNode.Obj, ctx: MaterializeCtx, depth: Int): Lowered {
        val b = LoweredObjectBuilder(node.keyArray.size)
        for (i in node.keyArray.indices) {
            val v = materializeValue(node.valueArray[i], ctx, depth + 1, null)
            if (node.keyArray[i] == "__proto__") continue
            b.set(node.keyArray[i], v)
        }
        val steps = b.get("steps")
        if (steps != null && JsCoercion.isArray(steps)) return b.buildDynamic()
        // lang-core containsDynamicValue: AST-shaped program data makes its element dynamic; it stays data.
        val k = b.get("k")?.pv
        if (k is OpenUIValue.Str && AstData.isAstKind(k.value)) return b.buildDynamic()
        return b.build()
    }

    private fun valueComp(node: AstNode.Comp, ctx: MaterializeCtx, depth: Int, selfId: String?): Lowered {
        val name = node.name
        if (node.isFunctionCall && !isRuntimeCall(name, ctx)) {
            SchemaValidation.unknownFunction(ctx, name)
            return Lowered.NULL
        }
        if (Builtins.isReservedCall(name)) {
            SchemaValidation.inlineReserved(ctx, name)
            return Lowered.NULL
        }
        if (isRuntimeCall(name, ctx)) {
            materializeLazy(node, ctx, NO_SCOPE, depth)?.let { return it.lw() }
            return materializeCall(node, lowerArgs(node, ctx, NO_SCOPE, depth), ctx, depth).lw()
        }
        val def = ctx.cat.components[name]
        if (def == null) {
            SchemaValidation.unknownComponent(ctx, name)
            return Lowered.NULL
        }
        return element(node, def, ctx, depth, selfId)
    }

    private fun element(node: AstNode.Comp, def: List<ParamDef>, ctx: MaterializeCtx, depth: Int, selfId: String?): Lowered {
        val name = node.name
        val args = node.argArray
        val props = LoweredObjectBuilder(def.size)
        var drop = false
        var i = 0
        while (i < def.size && i < args.size) {
            val param = def[i]
            val value = materializeValue(args[i], ctx, depth + 1, null)
            props.set(param.name, value)
            i++
            if (param.schema == null) continue
            // A prop's union is checked (native; lang-core leaves it unchecked), a call's arguments' are not.
            ctx.unions = true
            val checked = try { SchemaValidation.validate(value, param.schema, name, "/${param.name}", ctx, depth + 1) } finally { ctx.unions = false }
            when (checked) {
                is Lowered -> if (!SchemaValidation.isUndefined(checked)) props.set(param.name, checked)
                is Invalid -> when (val fallback = SchemaValidation.resolveInvalid(param.required, param.defaultValue)) {
                    is Invalid -> drop = true
                    is Lowered -> if (SchemaValidation.isUndefined(fallback)) props.remove(param.name) else props.set(param.name, fallback)
                }
            }
        }
        if (args.size > def.size) SchemaValidation.excessArgs(ctx, name, def.size, args.size)
        var stillInvalid: ArrayList<ParamDef>? = null
        for (p in def) {
            if (!p.required) continue
            val v = props.get(p.name)
            val pv = v?.pv
            if (v != null && !(pv is OpenUIValue.Null && !pv.isAbsent)) continue
            if (p.defaultValue != null) { props.set(p.name, p.defaultValue.lw()); continue }
            (stillInvalid ?: ArrayList<ParamDef>().also { stillInvalid = it }).add(p)
        }
        val missing = stillInvalid
        if (missing != null) {
            val sig = SchemaValidation.paramsSignature(name, def)
            for (p in missing) {
                if (props.indexOf(p.name) >= 0) SchemaValidation.nullRequired(ctx, name, "/${p.name}", sig)
                else SchemaValidation.missingRequired(ctx, name, "/${p.name}", sig)
            }
            return Lowered.NULL
        }
        if (drop) return Lowered.NULL
        return props.buildElement(name, selfId, node.componentId, ctx.partial, false)
    }
}
