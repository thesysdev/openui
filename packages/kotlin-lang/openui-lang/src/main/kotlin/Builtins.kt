package com.openui.lang

/** lang-core types.ts: CallDef, a call registry entry. */
internal class CallDef(
    @JvmField val kind: Kind,
    @JvmField val params: List<ParamDef>,
    /** Built-ins coerce their args: the runtime maps them by name, unvalidated. */
    @JvmField val builtin: Boolean,
    /** Lazy built-ins (@Each, Action, @Run, @Set, @Reset) get their args unevaluated. */
    @JvmField val lazy: Boolean,
) {
    enum class Kind { Function, Action }
}

/** lang-core parser/builtins.ts. */
internal object Builtins {
    private fun defs(vararg names: String): List<ParamDef> = names.map { ParamDef(it, false, null, null) }

    /** lang-core builtins.ts: BUILTIN_CALLS, in definition order. Immutable. */
    val CALLS: Map<String, CallDef> = LinkedHashMap<String, CallDef>().also { m ->
        val f = CallDef.Kind.Function
        val a = CallDef.Kind.Action
        m["Count"] = CallDef(f, defs("array"), true, false)
        m["First"] = CallDef(f, defs("array"), true, false)
        m["Last"] = CallDef(f, defs("array"), true, false)
        m["Sum"] = CallDef(f, defs("numbers"), true, false)
        m["Avg"] = CallDef(f, defs("numbers"), true, false)
        m["Min"] = CallDef(f, defs("numbers"), true, false)
        m["Max"] = CallDef(f, defs("numbers"), true, false)
        m["Sort"] = CallDef(f, defs("array", "field", "direction"), true, false)
        m["Filter"] = CallDef(f, defs("array", "field", "operator", "value"), true, false)
        m["Round"] = CallDef(f, defs("number", "decimals"), true, false)
        m["Abs"] = CallDef(f, defs("number"), true, false)
        m["Floor"] = CallDef(f, defs("number"), true, false)
        m["Ceil"] = CallDef(f, defs("number"), true, false)
        m["Each"] = CallDef(f, defs("array", "varName", "template"), true, true)
        m["Run"] = CallDef(a, defs("ref"), true, true)
        m["ToAssistant"] = CallDef(a, defs("message", "context"), true, false)
        m["OpenUrl"] = CallDef(a, defs("url"), true, false)
        m["Set"] = CallDef(a, defs("variable", "value"), true, true)
        m["Reset"] = CallDef(a, defs("variable"), true, true)
        m["Action"] = CallDef(a, listOf(ParamDef("steps", true, null, null)), true, true)
    }

    /** lang-core builtins.ts: ACTION_DEFS names (data `$defs`, never components). */
    val ACTION_DEF_NAMES: List<String> = listOf("ActionExpression", "OpenUrl", "ToAssistant")

    /** lang-core builtins.ts: isBuiltin. */
    fun isBuiltin(name: String): Boolean = CALLS.containsKey(name)

    /** True for a built-in function (lang-core `BUILTINS[name]`, as an own-key lookup). */
    fun isBuiltinFunction(name: String): Boolean = CALLS[name]?.kind == CallDef.Kind.Function

    /** lang-core builtins.ts: isStep without a library: a built-in step or Action. */
    fun isStep(name: String): Boolean = CALLS[name]?.kind == CallDef.Kind.Action

    /** lang-core builtins.ts: isReservedCall (own names only; lang-core's `in` also sees Object.prototype). */
    fun isReservedCall(name: String): Boolean = name == "Query" || name == "Mutation"

    // ─── Built-in function implementations (builtins.ts `fn`) ───

    /** lang-core builtins.ts: resolveField, a dot path of own-property reads. */
    fun resolveField(obj: Lowered, path: String): Lowered {
        if (path.isEmpty() || JsCoercion.isNullish(obj)) return Lowered.UNDEFINED
        if (path.indexOf('.') < 0) return OwnProperties.get(obj, path) ?: Lowered.UNDEFINED
        var cur: Lowered = obj
        for (p in path.split('.')) {
            if (JsCoercion.isNullish(cur)) return Lowered.UNDEFINED
            cur = OwnProperties.get(cur, p) ?: Lowered.UNDEFINED
        }
        return cur
    }

    private fun items(v: Lowered): Array<Lowered>? = when (v) {
        is LArr -> v.items
        is Lowered.Value -> (v.pv as? OpenUIArray)?.array?.let { a -> Array(a.size) { a[it].lw() } }
        is Lowered.Expr, is LObj, is LElement -> null
    }

    private fun orNull(v: Lowered): Lowered = if (JsCoercion.isNullish(v)) Lowered.NULL else v

    private fun sumOf(a: Array<Lowered>): Double {
        var acc = 0.0
        for (b in a) acc += JsCoercion.toNumber(b)
        return acc
    }

    private fun isNumeric(v: Lowered): Boolean {
        val p = v.pv
        return p is OpenUIValue.Num || (p is OpenUIValue.Str && !JsCoercion.stringToNumber(p.value).isNaN() && p.value != "")
    }

    /** A built-in function call on evaluated args (`args` by param name, absent when not given). */
    fun call(name: String, args: LoweredObjectBuilder, scratch: EvalScratch, depth: Int): Lowered {
        fun arg(key: String): Lowered = args.get(key) ?: Lowered.UNDEFINED
        // On the work budget: each array argument is walked once (elementwise charges its nested lists).
        for (i in 0 until args.size) { val v = args.values[i]; if (JsCoercion.isArray(v)) scratch.work(JsCoercion.arrayLength(v)) }
        when (name) {
            "Count" -> { val a = items(arg("array")); return OpenUIValue.Num(a?.size?.toDouble() ?: 0.0).lw() }
            "First" -> { val a = items(arg("array")) ?: return Lowered.NULL; return if (a.isEmpty()) Lowered.NULL else orNull(a[0]) }
            "Last" -> { val a = items(arg("array")) ?: return Lowered.NULL; return if (a.isEmpty()) Lowered.NULL else orNull(a[a.size - 1]) }
            "Sum" -> { val a = items(arg("numbers")); return OpenUIValue.Num(if (a != null) sumOf(a) else 0.0).lw() }
            "Avg" -> { val a = items(arg("numbers")); return OpenUIValue.Num(if (a != null && a.isNotEmpty()) sumOf(a) / a.size else 0.0).lw() }
            "Min", "Max" -> {
                val a = items(arg("numbers"))
                if (a == null || a.isEmpty()) return OpenUIValue.ZERO.lw()
                var acc = JsCoercion.toNumber(a[0])
                for (b in a) acc = if (name == "Min") Math.min(acc, JsCoercion.toNumber(b)) else Math.max(acc, JsCoercion.toNumber(b))
                return OpenUIValue.Num(acc).lw()
            }
            "Sort" -> return sort(arg("array"), arg("field"), arg("direction"), scratch)
            "Filter" -> return filter(arg("array"), arg("field"), arg("operator"), arg("value"))
            "Round" -> {
                val decimals = arg("decimals")
                val d = if (!JsCoercion.isNullish(decimals)) JsCoercion.toNumber(decimals) else 0.0
                val factor = StrictMath.pow(10.0, d)
                return elementwise(arg("number"), Op.Round, factor, scratch, depth)
            }
            "Abs" -> return elementwise(arg("number"), Op.Abs, 0.0, scratch, depth)
            "Floor" -> return elementwise(arg("number"), Op.Floor, 0.0, scratch, depth)
            "Ceil" -> return elementwise(arg("number"), Op.Ceil, 0.0, scratch, depth)
        }
        return Lowered.NULL
    }

    private enum class Op { Round, Abs, Floor, Ceil }

    private fun apply(op: Op, n: Double, factor: Double): Double = when (op) {
        Op.Round -> JsCoercion.jsRound(n * factor) / factor
        Op.Abs -> Math.abs(n)
        Op.Floor -> Math.floor(n)
        Op.Ceil -> Math.ceil(n)
    }

    /** lang-core builtins.ts: elementwise, on the nesting budget (each nested list is a level). */
    private fun elementwise(value: Lowered, op: Op, factor: Double, scratch: EvalScratch, depth: Int): Lowered =
        elementwise(value, op, factor, scratch, depth, java.util.IdentityHashMap()).lw()

    /**
     * Shared sub-arrays (a DAG) are mapped once per depth: the result is a DAG of the same shape.
     * Every result is static (numbers, null past the limit, arrays of them).
     */
    private fun elementwise(value: Lowered, op: Op, factor: Double, scratch: EvalScratch, depth: Int,
                            memo: java.util.IdentityHashMap<Any, HashMap<Int, OpenUIValue>>): OpenUIValue {
        val a = items(value) ?: return OpenUIValue.Num(apply(op, JsCoercion.toNumber(value), factor))
        if (depth >= NESTING_LIMIT) { scratch.depthLimit(); return OpenUIValue.NULL }
        if (depth > scratch.reached) scratch.reached = depth
        val key: Any = value.pv ?: value
        val byDepth = memo[key] ?: HashMap<Int, OpenUIValue>(2).also { memo[key] = it }
        byDepth[depth]?.let { return it }
        scratch.work(a.size)
        val r = OpenUIArray(Array(a.size) { elementwise(a[it], op, factor, scratch, depth + 1, memo) }, false)
        byDepth[depth] = r
        return r
    }

    private fun sort(array: Lowered, fieldV: Lowered, dirV: Lowered, scratch: EvalScratch): Lowered {
        val a = items(array) ?: return array
        val f = JsCoercion.stringOrEmpty(fieldV)
        val desc = (if (JsCoercion.isNullish(dirV)) "asc" else JsCoercion.toJsString(dirV)) == "desc"
        val collation = scratch.localeCompare()
        val sorted = JsSort.sort(a.copyOf(), JsSort.Compare { x, y ->
            val av = if (f.isNotEmpty()) resolveField(x, f) else x
            val bv = if (f.isNotEmpty()) resolveField(y, f) else y
            if (isNumeric(av) && isNumeric(bv)) {
                val diff = JsCoercion.toNumber(av) - JsCoercion.toNumber(bv)
                if (desc) -diff else diff
            } else {
                val cmp = collation.compare(JsCoercion.stringOrEmpty(av), JsCoercion.stringOrEmpty(bv)).toDouble()
                if (desc) -cmp else cmp
            }
        })
        return Values.array(sorted)
    }

    private fun filter(array: Lowered, fieldV: Lowered, opV: Lowered, value: Lowered): Lowered {
        val a = items(array) ?: return OpenUIArray.EMPTY.lw()
        val f = JsCoercion.stringOrEmpty(fieldV)
        val o = if (JsCoercion.isNullish(opV)) "==" else JsCoercion.toJsString(opV)
        val out = ArrayList<Lowered>()
        for (item in a) {
            val v = if (f.isNotEmpty()) resolveField(item, f) else item
            val keep = when (o) {
                "==" -> JsCoercion.looseEquals(v, value)
                "!=" -> !JsCoercion.looseEquals(v, value)
                ">" -> JsCoercion.toNumber(v) > JsCoercion.toNumber(value)
                "<" -> JsCoercion.toNumber(v) < JsCoercion.toNumber(value)
                ">=" -> JsCoercion.toNumber(v) >= JsCoercion.toNumber(value)
                "<=" -> JsCoercion.toNumber(v) <= JsCoercion.toNumber(value)
                "contains" -> JsCoercion.stringOrEmpty(v).contains(JsCoercion.stringOrEmpty(value))
                else -> false
            }
            if (keep) out.add(item)
        }
        return Values.array(out)
    }
}
