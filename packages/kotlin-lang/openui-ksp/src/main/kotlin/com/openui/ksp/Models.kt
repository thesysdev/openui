package com.openui.ksp

import com.google.devtools.ksp.symbol.ClassKind
import com.google.devtools.ksp.symbol.FileLocation
import com.google.devtools.ksp.symbol.KSClassDeclaration
import com.google.devtools.ksp.symbol.KSNode
import com.google.devtools.ksp.symbol.KSType
import com.google.devtools.ksp.symbol.KSValueParameter
import com.google.devtools.ksp.symbol.Modifier

// Kotlin types to OpenUI prop types (TypeModel), and parameter defaults read from the source.

/**
 * Where a type appears, which decides whether it may hold components: the runtime finds components
 * in a prop, in an object prop's fields (by dotted path), in arrays at any depth and as union cases;
 * not in an object inside an array, a map, or the params of actions, tools and functions.
 */
internal enum class Where {
    /** No components: maps, objects inside arrays, action / tool / function params, function results. */
    Data,
    /** A component prop, or a field of an object prop: everything. */
    Slot,
    /** An item of an array in a component prop: components, unions, arrays; objects of plain data. */
    Item,
    /** A union case: components, plain data, other unions. */
    Case,
}

internal fun OpenUIProcessor.enumEntries(d: KSClassDeclaration): List<KSClassDeclaration> =
    d.declarations.filterIsInstance<KSClassDeclaration>().filter { it.classKind == ClassKind.ENUM_ENTRY }.toList()

/** An enum class as a String enum (the entry names are the values) or an Int enum (`enum class X(val value: Int)`); null with an error. */
internal fun OpenUIProcessor.enumModel(d: KSClassDeclaration, at: KSNode): TypeModel? {
    val entries = enumEntries(d)
    val ctor = d.primaryConstructor?.parameters ?: emptyList()
    if (ctor.size == 1 && ctor[0].name?.asString() == "value" && ctor[0].type.resolve().qn() == "kotlin.Int") {
        if (d.location !is FileLocation) {
            log.error("OpenUI: Int enum `${d.simpleName.asString()}` is compiled (from another module or a library): OpenUI reads an Int enum's values " +
                "from its source, which is not part of this build. Declare the enum in this module, or use a String enum (its entry names are the values).", at)
            return null
        }
        val values = entries.map { e ->
            val loc = e.location as? FileLocation
            loc?.let { SourceDefaults.enumEntryInt(source(it.filePath), it.lineNumber, e.simpleName.asString()) }
                ?: run { log.error("OpenUI: Int enum `${d.simpleName.asString()}`: entry `${e.simpleName.asString()}` must pass an integer literal (`${e.simpleName.asString()}(1)`).", e); return null }
        }
        if (values.toSet().size != values.size) { log.error("OpenUI: Int enum `${d.simpleName.asString()}` has two entries with the same value.", at); return null }
        return TypeModel.IntEnum(d, entries.map { it.simpleName.asString() }, values)
    }
    if (entries.isEmpty()) { log.error("OpenUI: enum `${d.simpleName.asString()}` has no entries.", at); return null }
    val names = entries.map { it.simpleName.asString() }
    val wire = entries.map { e -> openUIName(e, "enum entry `${d.simpleName.asString()}.${e.simpleName.asString()}`", identifier = false) ?: e.simpleName.asString() }
    if (wire.toSet().size != wire.size) { log.error("OpenUI: enum `${d.simpleName.asString()}` has two entries with the same value (@OpenUIName).", at); return null }
    return TypeModel.Enum(d, names, wire)
}

/**
 * The model of [t] (nullability aside), or null with an error at [at]. [where] decides whether it may
 * hold components (see [Where]). [decoded] false: values of the type are only written (a tool's or
 * function's result), never read, so the defaults of its objects' fields are not needed.
 */
internal fun OpenUIProcessor.model(t: KSType, at: KSNode, what: String, where: Where, stack: Set<String> = emptySet(), decoded: Boolean = true): TypeModel? {
    val d = t.declaration.unalias()
    val qn = d.qualifiedName?.asString()
    (t.declaration as? com.google.devtools.ksp.symbol.KSTypeAlias)?.takeIf { annotation(it, NAME) != null && qn != "$PKG.OpenUIRules" }?.let { a ->
        log.error("OpenUI: $what: @OpenUIName on typealias `${a.simpleName.asString()}`: a typealias is named only for `OpenUIRules`; " +
            "name your own type instead (an enum, a sealed interface or a data class).", at)
        return null
    }
    // A typealias of a parameterized type (`typealias Names = List<String>`): its arguments are the aliased type's.
    (t.declaration as? com.google.devtools.ksp.symbol.KSTypeAlias)?.takeIf { it.typeParameters.isEmpty() && t.arguments.isEmpty() }?.let { a ->
        val target = a.type.resolve()
        if (target.arguments.isNotEmpty()) return model(if (t.isMarkedNullable) target.makeNullable() else target, at, what, where, stack, decoded)
    }
    fun fail(hint: String): TypeModel? { log.error("OpenUI: $what has type `${qn ?: t}`, which OpenUI cannot fill.$hint $SUPPORTED.", at); return null }
    when (qn) {
        "kotlin.String", "kotlin.Double", "kotlin.Int", "kotlin.Long", "kotlin.Float", "kotlin.Boolean" -> return TypeModel.Scalar(qn)
        "com.openui.lang.OpenUIValue" -> return TypeModel.AnyValue
        "kotlin.Pair", "kotlin.Triple" -> return fail(" `${d.simpleName.asString()}` is not supported: use a data class (an object `{a, b}`).")
        "kotlin.collections.List", IMMUTABLE_LIST -> {
            val item = t.arguments.firstOrNull()?.type?.resolve() ?: return fail("")
            if (item.qn() == "$PKG.OpenUIChild") return fail(" For children of any component type take `OpenUIChildren`.")
            // In a union case the list is read like an item, so the case can name the problem (see unionModel).
            val inner = when (where) { Where.Slot, Where.Item, Where.Case -> Where.Item; else -> Where.Data }
            val m = model(item.makeNotNullable(), at, what, inner, stack, decoded) ?: return null
            // `List<T?>`: items `T | null` (zod `T.nullable()`); a list of components holds components only.
            if (item.isMarkedNullable && m.holdsComponents) return fail(" A list of components cannot hold null.")
            return TypeModel.ListOf(m, immutable = qn == IMMUTABLE_LIST, itemNullable = item.isMarkedNullable)
        }
        "kotlin.collections.Map", IMMUTABLE_MAP -> {
            val k = t.arguments.getOrNull(0)?.type?.resolve()
            val v = t.arguments.getOrNull(1)?.type?.resolve() ?: return fail("")
            if (k?.qn() != "kotlin.String") return fail(" A Map's keys are strings: Map<String, T>.")
            if (v.isMarkedNullable) return fail(" A Map value cannot be null.")
            return model(v, at, what, Where.Data, stack, decoded)?.let { TypeModel.MapOf(it, immutable = qn == IMMUTABLE_MAP) }
        }
        "kotlin.collections.Set", "kotlin.Array" -> return fail(" Use a List instead.")
        "$PKG.OpenUIChildren", "$PKG.OpenUIChild", "$PKG.OpenUIRules", "$PKG.OpenUIBinding", "$PKG.OpenUIActionPlan" -> {
            val sn = d.simpleName.asString()
            val children = qn == "$PKG.OpenUIChildren" || qn == "$PKG.OpenUIChild"
            if (where == Where.Case && children) {
                log.error("OpenUI: $what: a union case cannot hold `$sn`. For a text or children (`string | Node[]`) hold a list: " +
                    "`@JvmInline value class Nodes(val v: List<Node>)`, `Node` being a union of components or a one-case union of any value " +
                    "(`@OpenUIName(\"Node\") sealed interface Node { @JvmInline value class Any(val v: OpenUIValue) : Node }`).", at)
            } else {
                log.error("OpenUI: $what has type `$sn`, which is only the type of a component's or model's own parameter, " +
                    "not of a union case, a list item, an object field, a map value or a param.", at)
            }
            return null
        }
    }
    if (qn != null && (qn.startsWith("java.util.Date") || qn.startsWith("java.time.") || qn.startsWith("kotlinx.datetime.")))
        return fail(" `${d.simpleName.asString()}` is not supported: use String (an ISO date) and parse it in the body.")
    if (qn == "androidx.compose.ui.graphics.Color") return fail(" `Color` is not supported: use String (a colour name or hex) or an enum.")
    if (d !is KSClassDeclaration) return fail("")
    val notHere = " A component or model is not supported here (inside a map, an object inside a list, a list inside a union case, or an action, tool or function param)."
    componentOf(d)?.let { name ->
        if (where == Where.Data) return fail(notHere)
        return TypeModel.Component(name, d.qualifiedName!!.asString())
    }
    modelOf(d)?.let { (name, definition) ->
        if (where == Where.Data) return fail(notHere)
        return TypeModel.Model(name, d.qualifiedName!!.asString(), definition)
    }
    if (d.classKind == ClassKind.ENUM_CLASS) return enumModel(d, at)?.let { named(d, it) }
    if (Modifier.SEALED in d.modifiers) return unionModel(d, at, what, where, stack, decoded)?.let { named(d, it) }
    if (Modifier.DATA in d.modifiers && d.classKind == ClassKind.CLASS) {
        if (d.typeParameters.isNotEmpty()) return fail(" A data class prop type cannot be generic.")
        if (qn in stack) return fail(" An object cannot contain itself; take a component (`<Name>Component`) or a list instead.")
        // In a union case the fields are read like a prop's, so the case can name the problem (see unionModel).
        val fieldsWhere = if (where == Where.Slot || where == Where.Case) Where.Slot else Where.Data
        val fields = fieldsOf(d.primaryConstructor?.parameters ?: emptyList(), doc(d), "object `${d.simpleName.asString()}`", stack + qn!!, fieldsWhere, decoded, at) ?: return null
        if (visibility(d) == null) return fail(" `${d.simpleName.asString()}` is private; make it internal or public.")
        return named(d, TypeModel.Object(d, fields))
    }
    return fail(if (Modifier.DATA in d.modifiers) "" else " A class is not a prop type: use a data class (an object), an enum, or a sealed interface (a union); anything else (a view model, a service) belongs in the body (`viewModel()`) or a CompositionLocal.")
}

/**
 * [m] with [d]'s `@OpenUIName`, if it has one: printed by that name, its schema in `$defs` (lang-core
 * tagSchemaId). A name is used by one type only, and never by a component or model.
 */
private fun OpenUIProcessor.named(d: KSClassDeclaration, m: TypeModel): TypeModel? {
    val qn = d.qualifiedName?.asString() ?: return m
    val name = openUIName(d, "type `${d.simpleName.asString()}`") ?: return m
    val other = typeNames.getOrPut(name) { qn }
    if (other != qn || (seen.containsKey(name) && seen[name] != d)) {
        if (badNames.add("type:$name:$qn")) log.error("OpenUI: @OpenUIName(\"$name\") on `${d.simpleName.asString()}`: the name is taken by ${if (other != qn) "`$other`" else "a component, model, function or action"}; names are unique.", d)
        return null
    }
    m.promptName = name
    return m
}

/**
 * The `@OpenUIName` of the typealias [t] is written as (`@OpenUIName("Rules") typealias Rules =
 * OpenUIRules`): `OpenUIRules` printed as `Rules`, its schema `$defs/Rules`, while the parameter stays
 * an `OpenUIRules` for `rememberOpenUIField`. Null without one; [ok] false after an error.
 */
internal fun OpenUIProcessor.aliasName(t: KSType, what: String): Pair<String?, Boolean> {
    val alias = t.declaration as? com.google.devtools.ksp.symbol.KSTypeAlias ?: return null to true
    val name = openUIName(alias, "typealias `${alias.simpleName.asString()}`") ?: return null to (annotation(alias, NAME) == null)
    val qn = alias.qualifiedName?.asString() ?: return name to true
    val other = typeNames.getOrPut(name) { qn }
    if (other != qn || seen.containsKey(name)) {
        if (badNames.add("type:$name:$qn")) log.error("OpenUI: $what: @OpenUIName(\"$name\") on `${alias.simpleName.asString()}`: the name is taken by ${if (other != qn) "`$other`" else "a component, model, function or action"}; names are unique.", alias)
        return null to false
    }
    return name to true
}

/**
 * A sealed interface as a union: its cases in declaration order, each a value class holding one value
 * (a component, a value, another union) or a data class (an object case). Nested unions are flattened
 * in the prompt.
 */
private fun OpenUIProcessor.unionModel(d: KSClassDeclaration, at: KSNode, what: String, where: Where, stack: Set<String>, decoded: Boolean): TypeModel? {
    val qn = d.qualifiedName!!.asString()
    val un = d.simpleName.asString()
    if (qn in stack) { log.error("OpenUI: $what: union `$un` cannot contain itself.", at); return null }
    // The cases are nested in the sealed interface, so their declaration order is the prompt's order.
    val all = d.getSealedSubclasses().toList()
    all.firstOrNull { it.parentDeclaration?.qualifiedName?.asString() != qn }?.let { s ->
        log.error("OpenUI: union `$un`: case `${s.simpleName.asString()}` must be declared inside `sealed interface $un { ... }`; the prompt lists the cases in their order there.", s)
        return null
    }
    val nested = d.declarations.filterIsInstance<KSClassDeclaration>().mapNotNull { it.qualifiedName?.asString() }.toList()
    val subs = all.sortedBy { nested.indexOf(it.qualifiedName?.asString()) }
    if (subs.isEmpty()) { log.error("OpenUI: $what: union `$un` needs cases: `@JvmInline value class A(val v: AComponent) : $un`.", at); return null }
    // A union case holds components unless the union sits where components cannot be.
    val caseWhere = if (where == Where.Data) Where.Data else Where.Case
    val cases = ArrayList<TypeModel.Case>()
    for (s in subs) {
        val sn = s.simpleName.asString()
        val params = s.primaryConstructor?.parameters ?: emptyList()
        val isValue = Modifier.VALUE in s.modifiers || Modifier.INLINE in s.modifiers
        val case = when {
            // A `data object` case is a string literal: its `@OpenUIName` or name (zod `z.literal`).
            s.classKind == ClassKind.OBJECT -> {
                val value = openUIName(s, "union `$un` case `$sn`", identifier = false) ?: sn
                TypeModel.Case(s, null, TypeModel.Literal(s, value))
            }
            isValue && params.size == 1 -> {
                val pt = params[0].type.resolve()
                if (pt.isMarkedNullable) { log.error("OpenUI: union `$un`: case `$sn` cannot hold null.", s); return null }
                val ct = model(pt, s, "union `$un` case `$sn`", caseWhere, stack + qn, decoded) ?: return null
                // A list of components is a children list: `string | Node[]`. Only one such case: an array goes to it.
                if (ct is TypeModel.ListOf && ct.holdsComponents && cases.any { (it.type as? TypeModel.ListOf)?.holdsComponents == true }) {
                    log.error("OpenUI: union `$un`: case `$sn`: a union holds one list of components at most.", s); return null
                }
                if (ct is TypeModel.Object && ct.holdsComponents) { log.error("OpenUI: union `$un`: case `$sn` cannot hold an object with components.", s); return null }
                TypeModel.Case(s, params[0].name!!.asString(), ct)
            }
            Modifier.DATA in s.modifiers && s.classKind == ClassKind.CLASS -> {
                if (s.typeParameters.isNotEmpty()) { log.error("OpenUI: union `$un`: case `$sn` cannot be generic.", s); return null }
                val fields = fieldsOf(params, doc(s), "union `$un` case `$sn`", stack + qn, Where.Data, decoded, at) ?: return null
                TypeModel.Case(s, null, TypeModel.Object(s, fields))
            }
            else -> {
                log.error("OpenUI: union `$un`: case `$sn` must be a value class holding one value (`@JvmInline value class $sn(val v: T) : $un`; a component, a value or another union), a data class (an object) or a data object (a literal).", s)
                return null
            }
        }
        cases += case
    }
    val union = TypeModel.Union(d, cases)
    val seen = HashSet<String>()
    for (leaf in union.leaves) if (!seen.add(leaf.propType)) {
        log.error("OpenUI: union `$un`: two cases hold the same type `${leaf.kotlin}` (nested unions included); the model could not tell them apart.", d)
        return null
    }
    if (union.drawsAll) generateUnionInvoke(union)
    return union
}

/**
 * For a union whose cases are all components (or unions of them): `operator fun <Union>.invoke()`,
 * which draws whichever component it holds, so `items.forEach { it() }` needs no `when`. Written once,
 * next to a union declared in this compilation.
 */
private fun OpenUIProcessor.generateUnionInvoke(u: TypeModel.Union) {
    val d = u.decl
    val qn = d.qualifiedName!!.asString()
    if (d.location !is FileLocation || !unionInvokes.add(qn)) return
    val vis = visibility(d) ?: return
    fun draw(x: TypeModel.Union, v: String, depth: Int): String = "when ($v) { " + x.cases.joinToString("; ") { c ->
        val held = "$v.${Codecs.quoteName(c.property!!)}"
        val t = c.type
        "is ${c.kotlin} -> " + if (t is TypeModel.Union) draw(t, held, depth + 1) else "$held(modifier)"
    } + " }"
    val un = d.simpleName.asString()
    val body = "/** Draws the component this [$un] holds (generated by openui-ksp): `items.forEach { it() }`. */\n" +
        "@Composable\n$vis operator fun $qn.invoke(modifier: androidx.compose.ui.Modifier = androidx.compose.ui.Modifier) {\n" +
        "    ${draw(u, "this", 0)}\n}\n"
    write(d.packageName.asString(), "${un}OpenUIInvoke", listOfNotNull(d.containingFile), body)
}

/**
 * `invoke()` for every sealed interface of this compilation whose cases all hold components (or such
 * unions), whether or not a component takes it, so `items.forEach { it() }` works for any of them.
 * Other sealed interfaces (an app's own state types) are left alone, silently. One whose case types
 * are not resolvable yet (they name a `<Name>Component` generated this round) is looked at again in
 * the next round.
 */
internal fun OpenUIProcessor.generateUnionInvokes(resolver: com.google.devtools.ksp.processing.Resolver) {
    fun classes(ds: Sequence<com.google.devtools.ksp.symbol.KSDeclaration>): Sequence<KSClassDeclaration> =
        ds.filterIsInstance<KSClassDeclaration>().flatMap { sequenceOf(it) + classes(it.declarations) }
    for (file in resolver.getAllFiles()) for (d in classes(file.declarations)) {
        if (d.classKind != ClassKind.INTERFACE || Modifier.SEALED !in d.modifiers) continue
        val qn = d.qualifiedName?.asString() ?: continue
        if (qn in unionInvokes) continue
        componentUnion(d, emptySet())?.let { generateUnionInvoke(it) }
    }
}

/** [d] as a union whose cases are all value classes holding a component or such a union; null otherwise (no error). */
private fun OpenUIProcessor.componentUnion(d: KSClassDeclaration, stack: Set<String>): TypeModel.Union? {
    val qn = d.qualifiedName?.asString() ?: return null
    if (qn in stack) return null
    val all = d.getSealedSubclasses().toList()
    if (all.isEmpty() || all.any { it.parentDeclaration?.qualifiedName?.asString() != qn }) return null
    val nested = d.declarations.filterIsInstance<KSClassDeclaration>().mapNotNull { it.qualifiedName?.asString() }.toList()
    val cases = ArrayList<TypeModel.Case>()
    for (s in all.sortedBy { nested.indexOf(it.qualifiedName?.asString()) }) {
        val params = s.primaryConstructor?.parameters ?: return null
        if (params.size != 1 || (Modifier.VALUE !in s.modifiers && Modifier.INLINE !in s.modifiers)) return null
        val t = params[0].type.resolve()
        if (t.isError || t.isMarkedNullable) return null
        val held = t.declaration.unalias() as? KSClassDeclaration ?: return null
        val type: TypeModel = componentOf(held)?.let { TypeModel.Component(it, held.qualifiedName!!.asString()) }
            ?: (if (held.classKind == ClassKind.INTERFACE && Modifier.SEALED in held.modifiers) componentUnion(held, stack + qn) else null)
            ?: return null
        cases += TypeModel.Case(s, params[0].name!!.asString(), type)
    }
    return TypeModel.Union(d, cases)
}

/** The prompt name and generated definition (`<Name>Model`) of an `@OpenUIModel` data class, or null when [d] is not one. */
internal fun OpenUIProcessor.modelOf(d: KSClassDeclaration): Pair<String, String>? {
    val a = annotation(d, MODEL) ?: return null
    val name = openUIName(d, "model `${d.simpleName.asString()}`") ?: d.simpleName.asString()
    val pkg = d.packageName.asString()
    val def = "${d.simpleName.asString()}Model"
    return name to (if (pkg.isEmpty()) def else "$pkg.$def")
}

/**
 * The fields of an object (or the params of an action, tool or function). Null with errors reported.
 * [decoded] as in [model]; [useSite] is where the type is used, for errors about a compiled class.
 */
internal fun OpenUIProcessor.fieldsOf(
    params: List<KSValueParameter>, d: Doc, owner: String, stack: Set<String>, where: Where = Where.Data,
    decoded: Boolean = true, useSite: KSNode? = null,
): List<TypeModel.Field>? {
    val out = ArrayList<TypeModel.Field>()
    var ok = true
    for (p in params) {
        val n = p.name!!.asString()
        if (varargParam(p, "$owner parameter `$n`")) { ok = false; continue }
        val t = p.type.resolve()
        // A compiled class (another module, a library) has no source here: its parameters are reported at the use.
        val compiled = p.location !is FileLocation
        val m = model(t.makeNotNullable(), if (compiled && useSite != null) useSite else p, "$owner parameter `$n`", where, stack, decoded)
        if (m == null) { ok = false; continue }
        val def = when {
            !p.hasDefault -> null
            // Only written (a result): the default is never applied by OpenUI, so it need not be read.
            compiled && !decoded -> null
            compiled -> { compiledDefault(p, owner, useSite); ok = false; null }
            else -> fieldDefault(p, m) ?: run { ok = false; null }
        }
        val wire = openUIName(p, "$owner parameter `$n`") ?: n
        if (out.any { it.name == wire }) { log.error("OpenUI: $owner: two parameters are called \"$wire\" (@OpenUIName); names are unique.", p); ok = false; continue }
        out += TypeModel.Field(wire, m, t.isMarkedNullable, def, d.params[n] ?: "", kotlinName = n)
    }
    return if (ok) out else null
}

// ---------------------------------------------------------------------------------------------
// Defaults: KSP gives only `hasDefault`, so the expression is read from the source at the parameter.

/** The tokens of [p]'s default expression (Kotlin's lexer over the declaring file); null when they cannot be read. */
internal fun OpenUIProcessor.defaultTokens(p: KSValueParameter): List<SourceDefaults.Token>? {
    val loc = p.location as? FileLocation ?: return null
    return SourceDefaults.defaultTokens(source(loc.filePath), loc.lineNumber, p.name!!.asString())?.takeIf { it.isNotEmpty() }
}

/** [p]'s default as a constant; null with an error reported at [p] when it is not one. */
internal fun OpenUIProcessor.constantDefault(p: KSValueParameter, example: String): SourceDefaults.Constant? {
    val toks = defaultTokens(p)
    if (toks == null) { badDefault(p, "?", example); return null }
    val c = SourceDefaults.constant(toks)
    if (c == null) badDefault(p, SourceDefaults.text(toks), example)
    return c
}

/**
 * The error for a defaulted parameter of a compiled class OpenUI reads values into (a prop's object,
 * an action's or tool's params): a default lives in the source, which another module's or a library's
 * class does not come with.
 */
internal fun OpenUIProcessor.compiledDefault(p: KSValueParameter, owner: String, useSite: KSNode?) {
    val n = p.name!!.asString()
    log.error("OpenUI: $owner parameter `$n` has a default, and OpenUI cannot read it: the class is compiled (from another module " +
        "or a library), so its source is not part of this build. Declare the class in this module, or remove the default " +
        "(a nullable parameter without a default is optional too; apply the default where you read the value).", useSite ?: p)
}

/** The error for a default that is not a constant of the parameter's type. */
internal fun OpenUIProcessor.badDefault(p: KSValueParameter, found: String, example: String) {
    log.error("OpenUI: `${p.name!!.asString()} = $found`: an OpenUI default is a constant (a number, string, boolean, null, enum entry, " +
        "`emptyList()`, `listOf(<constants>)`, `emptyMap()`), here $example. Otherwise use `= null` and apply the default in the body.", p)
}

/** `= null` is the only default a parameter of a type without constants takes (rules, a value, children, an object, a union, a component). */
internal fun OpenUIProcessor.nullDefault(p: KSValueParameter): Boolean {
    if (!p.hasDefault) return true
    val c = constantDefault(p, "`null`") ?: return false
    if (c != SourceDefaults.Constant.Null) { badDefault(p, SourceDefaults.text(defaultTokens(p)!!), "`null`"); return false }
    return true
}

internal fun OpenUIProcessor.example(m: TypeModel): String = when (m) {
    is TypeModel.Scalar -> when (m.simple) { "String" -> "`\"text\"`"; "Boolean" -> "`true`"; "Double", "Float" -> "`5.0`"; else -> "`5`" }
    is TypeModel.Enum -> "`${m.decl.simpleName.asString()}.${m.entries.firstOrNull() ?: "Entry"}`"
    is TypeModel.IntEnum -> "`${m.decl.simpleName.asString()}.${m.entries.firstOrNull() ?: "Entry"}`"
    is TypeModel.ListOf -> "`emptyList()`"
    is TypeModel.MapOf -> "`emptyMap()`"
    else -> "`null`"
}

/** One constant of a scalar or enum model: [TypeModel.Default.kotlin] the value, [TypeModel.Default.json] an OpenUIValue expression. */
internal fun OpenUIProcessor.constantOf(c: SourceDefaults.Constant, m: TypeModel): TypeModel.Default? = when {
    c is SourceDefaults.Constant.Bool && m is TypeModel.Scalar && m.simple == "Boolean" -> TypeModel.Default("${c.value}", "OpenUIValue.of(${c.value})")
    c is SourceDefaults.Constant.Number && m is TypeModel.Scalar && m.isNumber -> TypeModel.Default(c.kotlin, "OpenUIValue.of(${jsonDouble(c.json)})")
    c is SourceDefaults.Constant.Text && m is TypeModel.Scalar && m.simple == "String" -> SourceDefaults.literal(c.value).let { TypeModel.Default(it, "OpenUIValue.of($it)") }
    c is SourceDefaults.Constant.Name && m is TypeModel.Enum -> SourceDefaults.enumEntry(c, m.decl.simpleName.asString(), m.kotlin, m.entries)
        ?.let { e -> TypeModel.Default("${m.kotlin}.${Codecs.quoteName(e)}", "OpenUIValue.of(${SourceDefaults.literal(m.wireOf(e))})") }
    c is SourceDefaults.Constant.Name && m is TypeModel.IntEnum -> SourceDefaults.enumEntry(c, m.decl.simpleName.asString(), m.kotlin, m.entries)
        ?.let { e -> TypeModel.Default("${m.kotlin}.${Codecs.quoteName(e)}", "OpenUIValue.of(${m.values[m.entries.indexOf(e)].toDouble()})") }
    else -> null
}

internal fun OpenUIProcessor.jsonDouble(json: String): String = if ('.' in json || 'e' in json || 'E' in json) json else "$json.0"

/**
 * The default of a parameter of model [m]: a constant of its type, `null`, `emptyList()` /
 * `listOf(<constants>)` for a list of scalars or enums, `emptyMap()` for a map. Null with an error reported.
 */
internal fun OpenUIProcessor.fieldDefault(p: KSValueParameter, m: TypeModel): TypeModel.Default? {
    val ex = example(m)
    val c = constantDefault(p, ex) ?: return null
    if (c == SourceDefaults.Constant.Null) return TypeModel.Default("null", "null")
    val d = when {
        c is SourceDefaults.Constant.Items && m is TypeModel.ListOf -> {
            val items = c.values.map { constantOf(it, m.item) }
            if (items.any { it == null }) null
            else TypeModel.Default(m.wrap("listOf<${m.itemKotlin}>(${items.joinToString { it!!.kotlin }})"), "OpenUIArray(listOf(${items.joinToString { it!!.json }}))")
        }
        c == SourceDefaults.Constant.EmptyMap && m is TypeModel.MapOf ->
            TypeModel.Default(Codecs(propText = true).empty(m, false)!!, "OpenUIObject.Empty")
        else -> constantOf(c, m)
    }
    if (d == null) badDefault(p, SourceDefaults.text(defaultTokens(p)!!), ex)
    return d
}
