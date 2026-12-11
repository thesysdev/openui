package com.openui.lang

/** Where validation issues go: the materialize context, or a runtime `checkValue` collector. */
internal abstract class IssueSink {
    /** lang-core MaterializeCtx.partial: structural and enum checks defer while streaming. */
    abstract val partial: Boolean
    /** lang-core MaterializeCtx.cat; null for runtime checks. */
    abstract val cat: ParamMap?
    /** Every issue reported through this sink, counted so validation can tell a clean check. */
    fun issue(component: String, path: String, code: OpenUIErrorCode, message: String, severity: OpenUIErrorSeverity?) {
        issues++
        emit(component, path, code, message, severity)
    }
    protected abstract fun emit(component: String, path: String, code: OpenUIErrorCode, message: String, severity: OpenUIErrorSeverity?)
    @JvmField var issues: Int = 0
    /**
     * Whether unions (`anyOf`/`oneOf`) are checked: on for a component's props (native; lang-core
     * leaves a union unchecked), off for a call's arguments.
     */
    @JvmField var unions: Boolean = false
    /** (value, schema) pairs whose check reported nothing and kept the value: a shared value is checked once. */
    @JvmField var cleanChecks: java.util.IdentityHashMap<Any, java.util.IdentityHashMap<Any, Boolean>>? = null
}

/** lang-core parser/validation.ts. Validates lowered values; never mutates (copies on write). */
internal object SchemaValidation {

    private val SCALARS = setOf("string", "number", "boolean")

    fun isUndefined(v: Checked): Boolean = v is Lowered.Value && v.pv.let { it is OpenUIValue.Null && it.isAbsent }

    private fun obj(s: OpenUIValue?): OpenUIObject? = s as? OpenUIObject

    /** `{ $ref: "#/$defs/Name" }` → `"Name"`. */
    private fun refName(s: OpenUIObject): String? = (s["\$ref"] as? OpenUIValue.Str)?.value?.substringAfterLast('/')

    private fun isComposite(s: OpenUIObject): Boolean =
        s["\$ref"] != null || s["anyOf"] != null || s["oneOf"] != null || s["allOf"] != null

    private class Leaf(val expectedType: String?, val enumValues: List<OpenUIValue>?)

    private fun leafInfo(s: OpenUIObject): Leaf {
        val e = s["enum"]
        if (e is OpenUIArray) return Leaf(null, e.items)
        if (s["const"] != null) return Leaf(null, listOf(s["const"]!!))
        return when ((s["type"] as? OpenUIValue.Str)?.value) {
            "string" -> Leaf("string", null)
            "number", "integer" -> Leaf("number", null)
            "boolean" -> Leaf("boolean", null)
            else -> Leaf(null, null)
        }
    }

    private fun stringify(v: Lowered): String = when (v) {
        is Lowered.Value -> if (isUndefined(v)) "undefined" else OrderedJson.encodeLenient(v.pv)
        is Lowered.Expr, is LArr, is LObj, is LElement -> "{}"
    }

    /** lang-core validation.ts: getTypeFromSchema. */
    fun typeFromSchema(property: OpenUIValue?): String? {
        val p = obj(property) ?: return null
        refName(p)?.let { return it }
        val leaf = leafInfo(p)
        if (leaf.enumValues != null) return leaf.enumValues.joinToString("|") { stringify(it.lw()) }
        if (leaf.expectedType != null) return leaf.expectedType
        return (p["type"] as? OpenUIValue.Str)?.value
    }

    /** lang-core validation.ts: buildParamsSignature, e.g. `Header(title*: string, variant: "a"|"b")`. */
    fun paramsSignature(component: String, params: List<ParamDef>): String {
        val rendered = params.joinToString(", ") { p ->
            val type = typeFromSchema(p.schema)
            val marked = if (p.required) "${p.name}*" else p.name
            if (type != null) "$marked: $type" else marked
        }
        return "$component($rendered)"
    }

    // ─── Messages (validation.ts validationMessage) ───

    fun typeMismatch(sink: IssueSink, component: String, path: String, expected: String, actual: String) =
        sink.issue(component, path, OpenUIErrorCode.TypeMismatch, "field \"$path\" expects $expected but got $actual", null)

    fun missingRequired(sink: IssueSink, component: String, path: String, signature: String?) =
        sink.issue(component, path, OpenUIErrorCode.MissingRequired,
            "missing required field \"$path\"" + (if (signature != null) " — signature: $signature" else ""), null)

    fun nullRequired(sink: IssueSink, component: String, path: String, signature: String?) =
        sink.issue(component, path, OpenUIErrorCode.NullRequired,
            "required field \"$path\" cannot be null" + (if (signature != null) " — signature: $signature" else ""), null)

    fun unknownComponent(sink: IssueSink, component: String) {
        val available = sink.cat?.components?.keys
        sink.issue(component, "", OpenUIErrorCode.UnknownComponent, "Unknown component \"$component\" — not found in catalog or builtins" +
            (if (available != null && available.isNotEmpty()) ". Available components: ${available.joinToString(", ")}" else ""), null)
    }

    fun inlineReserved(sink: IssueSink, component: String) = sink.issue(component, "", OpenUIErrorCode.InlineReserved,
        "$component() must be declared as a top-level statement, not used inline as a value", null)

    fun excessArgs(sink: IssueSink, component: String, declared: Int, got: Int) = sink.issue(component, "", OpenUIErrorCode.ExcessArgs,
        "$component takes $declared arg(s), got $got (${got - declared} excess dropped)", null)

    fun unknownFunction(sink: IssueSink, component: String) = sink.issue(component, "", OpenUIErrorCode.UnknownFunction,
        "Unknown function \"@$component\": not a built-in or action step. The call evaluates to null", null)

    fun queryCycle(sink: IssueSink, cycle: List<String>) = sink.issue("Query", "", OpenUIErrorCode.QueryCycle,
        "Queries ${cycle.joinToString(", ")} read each other's results, so none of them can run first. They do not run", null)

    fun noRoot(sink: IssueSink, component: String, reason: String) {
        val message = when (reason) {
            "not-component" -> "root does not evaluate to a component"
            "fallback" -> "No root statement. Rendering the first statement that calls the root component $component"
            else -> if (component.isNotEmpty()) "No root statement, and no statement calls the root component $component" else "No root statement"
        }
        sink.issue(component, "", OpenUIErrorCode.NoRoot, message, if (reason == "fallback") OpenUIErrorSeverity.Warning else null)
    }

    /** lang-core validation.ts: resolveInvalidValue. A default, else INVALID when required, else undefined. */
    fun resolveInvalid(required: Boolean, defaultValue: OpenUIValue?): Checked {
        if (defaultValue != null) return defaultValue.lw()
        return if (required) Invalid else Lowered.UNDEFINED
    }

    // ─── Validators ───

    /** A sink that reports nothing: a union tries each case with it. */
    private class Quiet(private val outer: IssueSink) : IssueSink() {
        override val partial: Boolean get() = outer.partial
        override val cat: ParamMap? get() = outer.cat
        init { unions = outer.unions }
        override fun emit(component: String, path: String, code: OpenUIErrorCode, message: String, severity: OpenUIErrorSeverity?) = Unit
    }

    private fun unionOptions(s: OpenUIObject): OpenUIArray? =
        (s["anyOf"]?.takeUnless { it is OpenUIValue.Null } ?: s["oneOf"]?.takeUnless { it is OpenUIValue.Null }) as? OpenUIArray

    /**
     * A union in a component prop (native; lang-core passes any value through): the first case the
     * value fits whole gives it. A number or boolean that fits no case becomes its JavaScript text when a case
     * is a plain `string`; any other value that fits no case is a `type-mismatch` and invalid (nothing is
     * reported while the element streams). A named type alone (`$ref`) is not checked. A plain list of
     * actions is data the component receives as it is, even in an `ActionExpression` prop it does not
     * match (spec 1.0, section 6.3; lang-core checks no union).
     */
    private fun validateUnion(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink, depth: Int): Checked {
        val options = unionOptions(s) ?: return value
        if (isActionList(value, sink)) return value
        for (o in options.array) {
            // A case fits when its check reports nothing: one that only keeps a value by dropping some of
            // it (the items of `[1, 2]` checked as `string[]`) does not fit (zod).
            val quiet = Quiet(sink)
            val r = validate(value, o, component, path, quiet, depth + 1)
            if (r is Lowered && quiet.issues == 0) return r
        }
        val type = JsCoercion.typeOf(value)
        if ((type == "number" || type == "boolean") && options.array.any { o ->
                o is OpenUIObject && (o["type"] as? OpenUIValue.Str)?.value == "string" && o["enum"] == null && o["const"] == null
            }) return OpenUIValue.of(JsCoercion.toJsString(value)).lw()
        if (sink.partial) return value
        typeMismatch(sink, component, path, options.array.joinToString(" | ") { typeFromSchema(it) ?: "unknown" }, JsCoercion.jsType(value))
        return Invalid
    }

    /** A non-empty list whose every item is an action: a call to a step, `Action` or a library action, or a plan. */
    private fun isActionList(value: Lowered, sink: IssueSink): Boolean {
        fun isAction(item: Lowered): Boolean = when (item) {
            is Lowered.Expr -> (item.ast as? AstNode.Comp)?.let { sink.cat?.callDefs?.get(it.name)?.kind == CallDef.Kind.Action } == true
            is Lowered.Value -> item.pv is OpenUIActionPlanValue
            else -> false
        }
        return when (value) {
            is LArr -> value.items.isNotEmpty() && value.items.all(::isAction)
            is Lowered.Value -> (value.pv as? OpenUIArray)?.array?.let { a -> a.isNotEmpty() && a.all { it is OpenUIActionPlanValue } } == true
            else -> false
        }
    }

    private fun elementTypeName(v: Lowered): String = (v as? LElement)?.typeName ?: (v.pv as? OpenUIElement)?.typeName ?: ""

    private fun elementPosition(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink): Boolean {
        if (isComposite(s)) return false
        val t = s["type"]
        if (t is OpenUIValue.Str || s["enum"] is OpenUIArray || s["const"] != null) {
            typeMismatch(sink, component, path, if (t is OpenUIValue.Str) t.value else "a literal value", "component \"${elementTypeName(value)}\"")
            return true
        }
        return false
    }

    private fun slotRefNames(s: OpenUIObject): List<String?> {
        val options = s["anyOf"]?.takeUnless { it is OpenUIValue.Null } ?: s["oneOf"]?.takeUnless { it is OpenUIValue.Null }
        if (options == null) return listOf(refName(s))
        if (options !is OpenUIArray) return emptyList()
        return options.array.map { (it as? OpenUIObject)?.let(::refName) }
    }

    private fun onlyComponentSlot(s: OpenUIObject, sink: IssueSink): Boolean {
        val cat = sink.cat ?: return false
        val names = slotRefNames(s)
        return names.isNotEmpty() && names.all { it != null && cat.components.containsKey(it) }
    }

    private fun isObjectValue(v: Lowered): Boolean = when (v) {
        is LObj -> true
        is Lowered.Value -> v.pv.let { it is OpenUIObject || it is OpenUIActionPlanValue || it is ReactiveAssign }
        is Lowered.Expr, is LArr, is LElement -> false
    }

    private fun validateObject(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink, depth: Int): Checked {
        if (!isObjectValue(value)) {
            typeMismatch(sink, component, path, "object", JsCoercion.jsType(value))
            return Invalid
        }
        var out: LoweredObjectBuilder? = null
        fun copy(): LoweredObjectBuilder {
            var o = out
            if (o == null) {
                o = LoweredObjectBuilder(8)
                for (k in OwnProperties.keys(value)) o.set(k, OwnProperties.get(value, k)!!)
                out = o
            }
            return o
        }
        val props = s["properties"] as? OpenUIObject ?: OpenUIObject.Empty
        val requiredV = s["required"]
        val required: List<String> = if (requiredV is OpenUIArray) requiredV.array.map { JsCoercion.toJsStringLenient(it) } else emptyList()
        var invalid = false
        if (!sink.partial) {
            for (key in required) {
                val v = OwnProperties.get(value, key)
                if (v == null || JsCoercion.isNullish(v)) {
                    val fallback = ParserSchema.schemaDefault(props[key])
                    if (fallback != null) { copy().set(key, fallback.lw()); continue }
                    if (v != null) nullRequired(sink, component, "$path/$key", null) else missingRequired(sink, component, "$path/$key", null)
                    invalid = true
                }
            }
        }
        for (i in props.keyArray.indices) {
            val key = props.keyArray[i]
            val current = OwnProperties.get(value, key) ?: continue
            val sub = props.valueArray[i]
            val next: Lowered = when (val checked = validate(current, sub, component, "$path/$key", sink, depth + 1)) {
                is Lowered -> checked
                is Invalid -> when (val fallback = resolveInvalid(required.contains(key), ParserSchema.schemaDefault(sub))) {
                    is Lowered -> fallback
                    is Invalid -> { invalid = true; continue }
                }
            }
            if (next === current) continue
            val o = copy()
            if (isUndefined(next)) o.remove(key) else o.set(key, next)
        }
        if (invalid) return Invalid
        val o = out ?: return value
        return if (value is LObj) o.buildDynamic() else o.build()
    }

    private fun validateArray(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink, depth: Int): Checked {
        if (!JsCoercion.isArray(value)) {
            typeMismatch(sink, component, path, "array", JsCoercion.jsType(value))
            return Invalid
        }
        val items = s["items"] as? OpenUIObject ?: return value
        val n = JsCoercion.arrayLength(value)
        var out: ArrayList<Lowered>? = null
        for (i in 0 until n) {
            val item = JsCoercion.arrayItem(value, i)
            val next = validate(item, items, component, "$path/$i", sink, depth + 1)
            if (next !== item && out == null) {
                out = ArrayList(n)
                for (j in 0 until i) out.add(JsCoercion.arrayItem(value, j))
            }
            if (out != null && next is Lowered) out.add(next)
        }
        return if (out != null) Values.array(out) else value
    }

    private fun validateLeaf(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink): Boolean {
        val leaf = leafInfo(s)
        if (leaf.expectedType == null && leaf.enumValues == null) return false
        if (leaf.enumValues != null && sink.partial) return false
        val actual = JsCoercion.typeOf(value)
        if (leaf.enumValues != null) {
            if (!SCALARS.contains(actual)) return false
            val pv = value.pv
            if (pv != null && leaf.enumValues.any { JsCoercion.sameValueZero(it, pv) }) return false
            typeMismatch(sink, component, path, "one of [${leaf.enumValues.joinToString(", ") { stringify(it.lw()) }}]", stringify(value))
            return true
        }
        if (leaf.expectedType != actual) {
            typeMismatch(sink, component, path, leaf.expectedType!!, JsCoercion.jsType(value))
            return true
        }
        return false
    }

    /**
     * lang-core validation.ts: validateSchemaValue. The value itself, a cleaned copy, INVALID, or
     * undefined. On the nesting budget: past it the value is returned unchecked.
     */
    fun validate(value: Lowered, schema: OpenUIValue?, component: String, path: String, sink: IssueSink, depth: Int): Checked {
        val s = obj(schema) ?: return value
        val container = JsCoercion.isArray(value) || value is LObj || value.pv is OpenUIObject
        if (!container) return validateOnce(value, s, component, path, sink, depth)
        // Containers may be shared (a DAG of statements): a clean check is not repeated. A check that
        // reported issues is repeated at each path, as lang-core reports it there (exact diagnostics).
        val key: Any = value.pv ?: value
        // A check that was clean with unions checked is clean without; not the other way round.
        val cached = sink.cleanChecks?.get(key)?.get(s)
        if (cached != null && (cached || !sink.unions)) return value
        val before = sink.issues
        val r = validateOnce(value, s, component, path, sink, depth)
        if (r === value && sink.issues == before && fits(depth, Values.height(value))) {
            val m = sink.cleanChecks ?: java.util.IdentityHashMap<Any, java.util.IdentityHashMap<Any, Boolean>>().also { sink.cleanChecks = it }
            (m[key] ?: java.util.IdentityHashMap<Any, Boolean>().also { m[key] = it })[s] = sink.unions
        }
        return r
    }

    private fun validateOnce(value: Lowered, s: OpenUIObject, component: String, path: String, sink: IssueSink, depth: Int): Checked {
        if (JsCoercion.isNullish(value)) return value
        if (value is Lowered.Expr) return value
        if (AstData.isAstData(value)) return value
        if (depth >= NESTING_LIMIT) return value
        if (Values.isElement(value)) {
            // A component in a union of values (`string | any[]`) fits none of its cases; one with a
            // component or `any` case fits (a wrong child in a component slot is left to the slot).
            if (sink.unions && unionOptions(s) != null) return validateUnion(value, s, component, path, sink, depth)
            return if (elementPosition(value, s, component, path, sink)) Invalid else value
        }
        if (isComposite(s)) {
            if (!onlyComponentSlot(s, sink)) return if (sink.unions) validateUnion(value, s, component, path, sink, depth) else value
            typeMismatch(sink, component, path, slotRefNames(s).joinToString(" | ") { it ?: "undefined" },
                if (JsCoercion.isArray(value)) "array" else if (JsCoercion.typeOf(value) == "object") "plain object" else JsCoercion.typeOf(value))
            return Invalid
        }
        val type = (s["type"] as? OpenUIValue.Str)?.value
        if (type == "object") return validateObject(value, s, component, path, sink, depth)
        if (type == "array") return validateArray(value, s, component, path, sink, depth)
        return if (validateLeaf(value, s, component, path, sink)) Invalid else value
    }
}
