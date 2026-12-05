package com.openui.ksp

import com.google.devtools.ksp.symbol.KSType
import com.google.devtools.ksp.symbol.KSValueParameter

// One prop of a component: its declaration, how the generated entry reads it, the argument it passes.

internal class Prop(
    /** The parameter's Kotlin name. */
    val name: String,
    /** The prop's name as the model writes it (`@OpenUIName`, else [name]). */
    val wire: String,
    /** `OpenUIProp.of(...)`. */
    val decl: String,
    /** Statements that read the value into a local named like the parameter. */
    val reads: List<String>,
    /** `param = expr` arguments. */
    val args: List<String>,
)

/**
 * The generated reader's context; the statement it runs when a required prop has no value yet
 * (lang-core keeps such a component: its `$variable` or query is pending; the program never leaves a
 * required prop out or `null`, lang-core drops the component then), and the one it runs when the
 * prop's type has no empty value to read instead.
 */
internal const val CTX = "__openui_ctx"
internal const val PENDING = "$CTX.markPending()"
internal const val NOT_READY = "return null"

/**
 * The prop of component parameter [p] (not `modifier`), or null with an error reported at [p] that
 * names the fix. [description] is its `@param` text.
 */
internal fun OpenUIProcessor.componentProp(p: KSValueParameter, owner: String, description: String, codecs: Codecs): Prop? {
    val kn = p.name!!.asString()
    // The prop's name as the model writes it ([n]) and the parameter as Kotlin names it ([k]).
    val n = openUIName(p, "$owner parameter `$kn`") ?: kn
    val k = Codecs.quoteName(kn)
    val t = p.type.resolve()
    val nullable = t.isMarkedNullable
    val qn = t.qn()
    val desc = if (description.isEmpty()) "" else ", description = ${SourceDefaults.literal(description)}"
    val what = "$owner parameter `$kn`"
    if (varargParam(p, what)) return null
    if (t.isFunctionType || t.isSuspendFunctionType) {
        val composable = p.type.annotations.any { it.shortName.asString() == "Composable" }
        if (composable) log.error("OpenUI: $what: a `@Composable` lambda is not a prop; for children of any component type take `$n: OpenUIChildren`, for one component type its `<Name>Component` (`List<CardComponent>`).", p)
        else log.error("OpenUI: $what: a lambda is not a prop (plain lambdas are never actions); take an action as `$n: OpenUIActionPlan? = null`, or read the value from a CompositionLocal or a view model in the body.", p)
        return null
    }
    if (qn in SPECIAL_PROP_TYPES) return specialProp(p, t, qn, kn, n, k, desc, what, owner, codecs)
    fun missing(fallback: String?, empty: String? = null): String = missingRead(nullable, fallback, empty)
    val m = model(t.makeNotNullable(), p, what, Where.Slot) ?: return null
    val def = when {
        !p.hasDefault -> null
        m is TypeModel.Scalar || m is TypeModel.Enum || m is TypeModel.IntEnum || (m is TypeModel.ListOf && !m.holdsComponents) || m is TypeModel.MapOf ->
            fieldDefault(p, m) ?: return null
        // A list of components or models defaults to empty (react `z.array(Item.ref).default([])`).
        m is TypeModel.ListOf && !nullable -> emptyListDefault(p, m) ?: return null
        else -> if (nullDefault(p)) null else return null
    }
    val hasValue = def != null && def.kotlin != "null"
    val required = if (!nullable) ", required = true" else ""
    val defaultArg = if (hasValue) ", default = ${def.json}" else ""
    val fallback = if (hasValue) def.kotlin else null
    val decl = "OpenUIProp.of(\"$n\", ${m.propType}$required$defaultArg$desc)"
    if (!m.holdsComponents) {
        val reads = ArrayList<String>()
        // An Int prop: a fraction is rounded (JavaScript Math.round) and reported as a warning.
        if (m is TypeModel.Scalar && (m.simple == "Int" || m.simple == "Long"))
            reads += "$CTX.number(\"$n\")?.let { __openui_x -> if (__openui_x != kotlin.math.floor(__openui_x)) $CTX.reportRounded(\"$n\") }"
        // A String prop given a number or boolean (a `$variable`, a query result) reads it as text, JavaScript
        // String(x) (react draws `{props.title}` the same way): 42 -> "42", 1e21 -> "1e+21", true -> "true".
        val read = if (m is TypeModel.Scalar && m.simple == "String")
            "(__openui_v.stringOrNull() ?: if (__openui_v.numberOrNull() != null || __openui_v.boolOrNull() != null) __openui_v.toJsString() else null)"
        else codecs.read(m, "__openui_v")
        reads += "val $k = $CTX.value(\"$n\").takeUnless { it.isNull }?.let { __openui_v -> $read }${unionMismatch(m, n)}${missing(fallback, codecs.empty(m, false))}"
        return Prop(kn, n, decl, reads, listOf("$k = $k"))
    }
    val read = slotRead(m, "$CTX.value(\"$n\")", SourceDefaults.literal(n), codecs)
    // A required list holds the draw while absent, like any required prop; present but not a list, it reads as empty.
    val reads = if (m is TypeModel.ListOf) {
        if (nullable) listOf("val $k = if ($CTX.value(\"$n\").isNull) null else $read")
        else if (fallback != null) listOf("val $k = if ($CTX.value(\"$n\").isNull) $fallback else $read ?: $fallback")
        else listOf("if ($CTX.value(\"$n\").isNull) { $PENDING }", "val $k = $read ?: ${m.wrap("emptyList()")}")
    } else listOf("val $k = $read${unionMismatch(m, n)}${missing(null)}")
    return Prop(kn, n, decl, reads, listOf("$k = $k"))
}

/** The types [specialProp] reads: actions, bindings, children, one child, rules. */
private val SPECIAL_PROP_TYPES = setOf(
    "$PKG.OpenUIActionPlan", "com.openui.lang.OpenUIActionPlanValue", "$PKG.OpenUIBinding", "$PKG.OpenUIChildren", "$PKG.OpenUIChild", "$PKG.OpenUIRules",
)

/** The prop of [p] whose type [qn] is one of [SPECIAL_PROP_TYPES], or null with an error reported at [p]. */
private fun OpenUIProcessor.specialProp(
    p: KSValueParameter, t: KSType, qn: String?, kn: String, n: String, k: String, desc: String, what: String, owner: String, codecs: Codecs,
): Prop? {
    val nullable = t.isMarkedNullable
    when (qn) {
        "$PKG.OpenUIActionPlan" -> {
            if (!nullable) { log.error("OpenUI: $what: an action is optional (null when the model wrote none); declare it `$n: OpenUIActionPlan? = null`.", p); return null }
            if (!nullDefault(p)) return null
            return Prop(kn, n, "OpenUIProp.of(\"$n\", OpenUIPropType.Action$desc)", listOf("val $k = $CTX.actionPlan(\"$n\")"), listOf("$k = $k"))
        }
        "com.openui.lang.OpenUIActionPlanValue" -> {
            log.error("OpenUI: $what: take an action as `$n: OpenUIActionPlan? = null` (call it, or pass it to LocalOpenUITrigger).", p); return null
        }
        "$PKG.OpenUIBinding" -> return bindingProp(p, t, owner, desc, codecs)
        "$PKG.OpenUIChildren" -> {
            if (!nullDefault(p)) return null
            val reads = if (nullable) listOf("val $k = if ($CTX.value(\"$n\").isNull) null else $CTX.anyChildren(\"$n\")")
                else listOf("if (!$CTX.has(\"$n\")) { $PENDING }", "val $k = $CTX.anyChildren(\"$n\")")
            return Prop(kn, n, "OpenUIProp.of(\"$n\", OpenUIPropType.ArrayOf(OpenUIPropType.AnyValue)${if (!nullable) ", required = true" else ""}$desc)", reads, listOf("$k = $k"))
        }
        "$PKG.OpenUIChild" -> {
            // One child of any component type (`any`); a typed child is its `<Name>Component`.
            if (!nullDefault(p)) return null
            return Prop(kn, n, "OpenUIProp.of(\"$n\", OpenUIPropType.AnyValue${if (!nullable) ", required = true" else ""}$desc)",
                listOf("val $k = $CTX.childOf(\"$n\")${missingRead(nullable, null, null)}"), listOf("$k = $k"))
        }
        "$PKG.OpenUIRules" -> {
            if (!nullDefault(p)) return null
            val (alias, ok) = aliasName(t, what)
            if (!ok) return null
            val type = alias?.let { "OpenUIPropType.Named(${SourceDefaults.literal(it)}, OpenUIRules.type)" } ?: "OpenUIRules.type"
            return Prop(kn, n, "OpenUIProp.of(\"$n\", $type${if (!nullable) ", required = true" else ""}$desc)",
                listOf("val $k = OpenUIRules.of($CTX.value(\"$n\"))${missingRead(nullable, null, "OpenUIRules()")}"), listOf("$k = $k"))
        }
        else -> return null
    }
}

/**
 * For a union prop: a value that fits none of its cases (a wrong child component aside) is reported as
 * `type-mismatch`, then read as missing (an optional prop is null, a required one drops the component).
 */
private fun unionMismatch(m: TypeModel, n: String): String =
    if (m !is TypeModel.Union) "" else " ?: run { $CTX.reportMismatch(\"$n\"${if (m.holdsComponents) "" else ", holdsComponents = false"}); null }"

/**
 * The default of a list of components or models: `emptyList()` only (absent, the list is empty; the
 * schema's `default` is `[]`). Null with an error reported at [p] for anything else.
 */
private fun OpenUIProcessor.emptyListDefault(p: KSValueParameter, m: TypeModel.ListOf): TypeModel.Default? {
    val c = constantDefault(p, "`emptyList()`") ?: return null
    if (c is SourceDefaults.Constant.Items && c.values.isEmpty()) return TypeModel.Default(m.wrap("emptyList()"), "OpenUIArray(emptyList())")
    badDefault(p, SourceDefaults.text(defaultTokens(p)!!), "`emptyList()` (a list of components or models defaults to empty only)")
    return null
}

/**
 * The tail of a read that found no value of the type (absent, or of another type, which react-lang does
 * not report either): the default, null, the type's [empty] value (a required prop without a value yet:
 * pending), or the not-ready return (no empty value).
 */
private fun missingRead(nullable: Boolean, fallback: String?, empty: String?): String = when {
    fallback != null -> " ?: $fallback"
    nullable -> ""
    empty != null -> " ?: run { $PENDING; $empty }"
    else -> " ?: run { $NOT_READY }"
}

/**
 * `x: OpenUIBinding<T>` (required) or `x: OpenUIBinding<T?>` (optional: the value type is nullable): a
 * `$binding<T>` prop. The component always gets a binding inside a message (a variable, a literal or
 * nothing), so the binding itself is never null and takes no default.
 */
private fun OpenUIProcessor.bindingProp(p: KSValueParameter, t: KSType, owner: String, desc: String, codecs: Codecs): Prop? {
    val kn = p.name!!.asString()
    val n = openUIName(p, "$owner parameter `$kn`") ?: kn
    val k = Codecs.quoteName(kn)
    val what = "$owner parameter `$kn`"
    val arg = t.arguments.firstOrNull()?.type?.resolve()
    if (arg == null) { log.error("OpenUI: $what: OpenUIBinding needs its value type: `OpenUIBinding<String>`.", p); return null }
    val inner = shortType(arg.makeNotNullable())
    if (t.isMarkedNullable) {
        log.error("OpenUI: $what: a binding is never null; an optional one has a nullable value type: `$n: OpenUIBinding<$inner?>` (no `?` after the binding, no default).", p)
        return null
    }
    if (p.hasDefault) { log.error("OpenUI: $what: a binding takes no default (OpenUI always passes one); make the value type nullable for an optional one: `$n: OpenUIBinding<$inner?>`.", p); return null }
    val m = model(arg.makeNotNullable(), p, what, Where.Data) ?: return null
    val valueUnion = m is TypeModel.Union && !m.holdsComponents
    if (m !is TypeModel.Scalar && m !is TypeModel.Enum && m !is TypeModel.IntEnum && m !is TypeModel.ListOf && m !is TypeModel.MapOf && m !is TypeModel.AnyValue && !valueUnion) {
        log.error("OpenUI: $what: a binding holds a string, number, boolean, enum, list, map, a union of values or OpenUIValue, not `${m.kotlin}`.", p); return null
    }
    val valueNullable = arg.isMarkedNullable
    // A required union shows its first case holding a scalar or a list, with that type's empty value, while
    // the variable has none (Swift's union binding; react passes undefined).
    val unionEmpty = if (valueUnion && !valueNullable) {
        val c = (m as TypeModel.Union).cases.firstOrNull { it.property != null && (it.type is TypeModel.Scalar || it.type is TypeModel.ListOf) }
        if (c == null) {
            log.error("OpenUI: $what: a required union binding shows its first case holding a string, number, boolean or list while the variable has none, and `$inner` has no such case; add one, or make it optional: `$n: OpenUIBinding<$inner?>`.", p); return null
        }
        "${c.kotlin}(${codecs.empty(c.type, false)})"
    } else null
    val tk = m.kotlin + if (valueNullable) "?" else ""
    val empty = unionEmpty ?: codecs.empty(m, valueNullable)!!
    val encode = if (valueNullable) "{ __openui_x -> if (__openui_x == null) OpenUIValue.NULL else ${codecs.write(m, "__openui_x")} }" else "{ __openui_x -> ${codecs.write(m, "__openui_x")} }"
    val required = !valueNullable
    val reads = ArrayList<String>()
    if (required) reads += "if (!$CTX.has(\"$n\")) { $PENDING }"
    // A String binding shows any other value as its text, JavaScript String(x) (react's `<input value={5}>`
    // shows "5"; an array "x,y"), so the field shows what a submit sends.
    val decode = if (m is TypeModel.Scalar && m.simple == "String") "__openui_v.stringOrNull() ?: __openui_v.toJsString()" else codecs.read(m, "__openui_v")
    reads += "val $k = $CTX.binding<$tk>(\"$n\", $empty, { __openui_v -> $decode }, $encode)"
    return Prop(kn, n, "OpenUIProp.of(\"$n\", ${m.propType}${if (required) ", required = true" else ""}, bindable = true$desc)", reads, listOf("$k = $k"))
}

/**
 * Reports a `vararg` parameter [p] ([what] names it): OpenUI passes a prop or param as one value, so the
 * generated code could not call the declaration with it. True when [p] is one.
 */
internal fun OpenUIProcessor.varargParam(p: KSValueParameter, what: String): Boolean {
    if (!p.isVararg) return false
    log.error("OpenUI: $what: a vararg parameter is not supported; take a list: `${p.name!!.asString()}: List<${shortType(p.type.resolve())}>`.", p)
    return true
}

/** [t] with simple names, for messages: `List<String>`. */
private fun shortType(t: KSType): String =
    t.declaration.simpleName.asString() + (if (t.arguments.isEmpty()) "" else t.arguments.joinToString(", ", "<", ">") { a -> a.type?.resolve()?.let(::shortType) ?: "*" }) +
        (if (t.isMarkedNullable) "?" else "")

// ---------------------------------------------------------------------------------------------
// Types holding components: read through the context's slots. A component value takes the next
// child of its slot (the runtime's order: depth first through arrays), so lists, nested lists and
// unions match their components by position.

/** An expression reading [m] (it holds components) from [value], whose slot is [path] (a string expression), as `T?`. */
internal fun OpenUIProcessor.slotRead(m: TypeModel, value: String, path: String, codecs: Codecs): String = when {
    m is TypeModel.Element ->
        "$CTX.childOf($path)?.let { __openui_c -> if (__openui_c.typeName == ${SourceDefaults.literal(m.leafName)}) ${m.of}($CTX, __openui_c) else $CTX.wrongChild($path, __openui_c) }"
    m is TypeModel.Object -> "${objectSlotReader(m, codecs)}($CTX, $value, $path)"
    else -> "${cursorReader(m, codecs)}($CTX, $value, OpenUIChildCursor($CTX.childrenOf($path), $path))"
}

/** A helper `(ctx, value, path) -> T?` for an object prop with component fields (each read at `path.field`). */
private fun OpenUIProcessor.objectSlotReader(o: TypeModel.Object, codecs: Codecs): String = codecs.helper("obj:${o.kotlin}") { name ->
    val sb = StringBuilder("private fun $name($CTX: OpenUIComponentContext, v: OpenUIValue, p: kotlin.String): ${o.kotlin}? {\n")
    sb.append("    val o = v as? OpenUIObject ?: return null\n")
    for (f in o.fields) {
        val raw = "(o[${SourceDefaults.literal(f.name)}] ?: OpenUIValue.NULL)"
        val read = if (f.type.holdsComponents) slotRead(f.type, raw, "p + ${SourceDefaults.literal("." + f.name)}", codecs)
            else "$raw.takeUnless { it.isNull }?.let { x -> ${codecs.read(f.type, "x")} }"
        val missing = if (f.type is TypeModel.ListOf && f.type.holdsComponents && !f.nullable) f.type.wrap("emptyList()") else codecs.fallback(f, "return null")
        sb.append("    val ${Codecs.local(f.kotlinName)} = $read${codecs.elvis(missing)}\n")
    }
    sb.append("    return ${o.kotlin}(").append(o.fields.joinToString(", ") { "${Codecs.quoteName(it.kotlinName)} = ${Codecs.local(it.kotlinName)}" }).append(")\n}\n")
    sb.toString()
}

/** A helper `(ctx, value, cursor) -> T?` for a component, a model, a union holding them or a list of them, inside a slot. */
private fun OpenUIProcessor.cursorReader(m: TypeModel, codecs: Codecs): String = codecs.helper("cur:${m.kotlin}") { name ->
    val head = "private fun $name($CTX: OpenUIComponentContext, v: OpenUIValue, k: OpenUIChildCursor): ${m.kotlin}? {\n"
    when (m) {
        is TypeModel.Element -> head +
            "    if (v !is OpenUIElement) { k.skip(v); return null }\n" +
            "    val ch = k.next() ?: return null\n" +
            "    return if (ch.typeName == ${SourceDefaults.literal(m.leafName)}) ${m.of}($CTX, ch) else k.wrong($CTX, ch)\n}\n"
        is TypeModel.Union -> head + elementLeaves(m).let { leaves ->
            if (leaves.isEmpty()) "    if (v is OpenUIElement) { k.skip(v); return null }\n"
            else "    if (v is OpenUIElement) {\n" +
                "        val ch = k.next() ?: return null\n" +
                "        return when (ch.typeName) { " + leaves.joinToString("; ") { (c, make) -> "${SourceDefaults.literal(c)} -> ${make("ch")}" } + "; else -> k.wrong($CTX, ch) }\n" +
                "    }\n"
        } +
            m.cases.filter { it.type is TypeModel.ListOf && it.type.holdsComponents }.joinToString("") { c ->
                // A list of components fits an array of components only (`["w"]` is another case's, or none).
                "    if (v is OpenUIArray && k.holdsOnlyComponents(v)) return ${cursorReader(c.type, codecs)}($CTX, v, k)?.let { ${c.kotlin}(it) }\n"
            } +
            "    k.skip(v)\n" + codecs.unionValueCases(m, "v") + nestedValueCases(m, "v", codecs) +
            "    return null\n}\n"
        is TypeModel.ListOf -> head +
            "    val items = (v as? OpenUIArray)?.items ?: run { k.skip(v); return null }\n" +
            "    val out = ArrayList<${m.item.kotlin}>(items.size)\n" +
            (if (m.item.holdsComponents && !m.item.takesArray) {
                // react-lang renderDeep: a nested array (`[list]` with `list` an @Each) is its items in place.
                "    k.readFlattened(items, out) { x -> ${cursorReader(m.item, codecs)}($CTX, x, k) }\n"
            } else {
                "    for (x in items) ${if (m.item.holdsComponents) "${cursorReader(m.item, codecs)}($CTX, x, k)" else codecs.read(m.item, "x")}?.let { out.add(it) }\n"
            }) +
            "    return ${m.wrap("out")}\n}\n"
        else -> error("no cursor reader for $m")
    }
}

/** An array can be a value of this type: a list, any value, or a union with one of them. */
private val TypeModel.takesArray: Boolean get() = when (this) {
    is TypeModel.ListOf, TypeModel.AnyValue -> true
    is TypeModel.Union -> leaves.any { it.takesArray }
    else -> false
}

/**
 * The value cases (strings, numbers, data) of the unions nested in [u] that also hold components, each
 * built up to [u]'s case ([Codecs.unionValueCases] reads only [u]'s own value cases): `Outer.Inner(Inner.Text("hi"))`.
 */
private fun nestedValueCases(u: TypeModel.Union, v: String, codecs: Codecs, wrap: (String) -> String = { it }): String =
    u.cases.filter { it.type is TypeModel.Union && it.type.holdsComponents }.joinToString("") { c ->
        val inner = c.type as TypeModel.Union
        val up = { x: String -> wrap(if (c.property == null) x else "${c.kotlin}($x)") }
        inner.cases.filter { !it.type.holdsComponents }.joinToString("") { ic ->
            "    ${codecs.readCase(ic.type, v)}?.let { return ${up(if (ic.property == null) "it" else "${ic.kotlin}(it)")} }\n"
        } + nestedValueCases(inner, v, codecs, up)
    }

/** The component and model cases of [u], nested unions flattened: each one's name and how to build the case from a child. */
private fun elementLeaves(u: TypeModel.Union): List<Pair<String, (String) -> String>> = u.cases.flatMap { c ->
    when (val t = c.type) {
        is TypeModel.Element -> listOf(t.leafName to { ch: String -> "${t.of}($CTX, $ch)?.let { ${c.kotlin}(it) }" })
        is TypeModel.Union -> elementLeaves(t).map { (name, make) -> name to { ch: String -> "${make(ch)}?.let { ${c.kotlin}(it) }" } }
        else -> emptyList()
    }
}
