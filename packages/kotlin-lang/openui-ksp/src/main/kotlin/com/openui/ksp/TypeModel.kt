package com.openui.ksp

import com.google.devtools.ksp.symbol.KSClassDeclaration

/**
 * The Kotlin types a typed prop, an object field, an action or tool param or a function param may
 * have (README "Components"), and the code each needs: its prompt type (an `OpenUIPropType`
 * expression), how to read it from an `OpenUIValue`, and how to write it as one. Reading never throws:
 * a value of the wrong shape reads as null.
 */
internal sealed class TypeModel {
    /** The Kotlin type, non-null (`kotlin.String`, `kotlin.collections.List<a.B>`). */
    abstract val kotlin: String

    /** The `OpenUIPropType` expression of the type itself. */
    abstract val basePropType: String

    /** The type's `@OpenUIName`: printed by that name, its schema `$defs/<name>` (lang-core tagSchemaId); null: inline. */
    var promptName: String? = null

    /** The `OpenUIPropType` expression. */
    val propType: String get() = promptName?.let { "OpenUIPropType.Named(${SourceDefaults.literal(it)}, $basePropType)" } ?: basePropType

    /** True when a value of this type may hold a component (it is read through the context's slots). */
    open val holdsComponents: Boolean get() = false

    class Scalar(override val kotlin: String) : TypeModel() {
        val simple: String = kotlin.removePrefix("kotlin.")
        val isNumber: Boolean get() = simple in setOf("Double", "Int", "Long", "Float")
        override val basePropType: String get() = when (simple) { "String" -> "OpenUIPropType.Text"; "Boolean" -> "OpenUIPropType.Bool"; else -> "OpenUIPropType.Number" }
    }

    /** A String enum: the model writes each entry's [wire] value (`@OpenUIName`, else the name exactly as declared). */
    class Enum(val decl: KSClassDeclaration, val entries: List<String>, val wire: List<String> = entries) : TypeModel() {
        override val kotlin: String = decl.qualifiedName!!.asString()
        override val basePropType: String get() = "OpenUIPropType.Choice(listOf(${wire.joinToString { SourceDefaults.literal(it) }}))"
        /** The value of entry [e]. */
        fun wireOf(e: String): String = wire[entries.indexOf(e)]
    }

    /** An Int enum (`enum class Level(val value: Int) { Low(1), High(2) }`): the model writes the numbers. */
    class IntEnum(val decl: KSClassDeclaration, val entries: List<String>, val values: List<Int>) : TypeModel() {
        override val kotlin: String = decl.qualifiedName!!.asString()
        override val basePropType: String get() = "OpenUIPropType.IntChoice(listOf(${values.joinToString()}))"
    }

    /**
     * A list; [immutable] for `kotlinx.collections.immutable.ImmutableList<T>` (read into a persistent
     * list); [itemNullable] for `List<T?>`, whose items are `T | null` (zod `T.nullable()`).
     */
    class ListOf(val item: TypeModel, val immutable: Boolean = false, val itemNullable: Boolean = false) : TypeModel() {
        /** The item's Kotlin type, `?` included. */
        val itemKotlin: String = item.kotlin + if (itemNullable) "?" else ""
        override val kotlin: String = (if (immutable) "kotlinx.collections.immutable.ImmutableList" else "kotlin.collections.List") + "<$itemKotlin>"
        /** [list] (a `List<T>` expression, maybe null-safe) as this type. */
        fun wrap(list: String): String = if (immutable) "kotlinx.collections.immutable.persistentListOf<$itemKotlin>().addAll($list)" else list
        override val basePropType: String get() = "OpenUIPropType.ArrayOf(${if (itemNullable) "OpenUIPropType.Nullable(${item.propType})" else item.propType})"
        override val holdsComponents: Boolean get() = item.holdsComponents
    }

    /** A map with string keys; [immutable] for `kotlinx.collections.immutable.ImmutableMap<String, T>`. */
    class MapOf(val value: TypeModel, val immutable: Boolean = false) : TypeModel() {
        override val kotlin: String = (if (immutable) "kotlinx.collections.immutable.ImmutableMap" else "kotlin.collections.Map") + "<kotlin.String, ${value.kotlin}>"
        override val basePropType: String get() = "OpenUIPropType.Record(${value.propType})"
    }

    /**
     * One field of an object (or a param of an action, tool or function). zod: a non-null field is
     * required (also with a default, `.default(x)`); a nullable one optional.
     */
    class Field(val name: String, val type: TypeModel, val nullable: Boolean, val default: Default?, val description: String, val kotlinName: String = name) {
        fun decl(): String {
            val extra = buildList {
                if (!nullable) add("required = true")
                if (default != null && default.json != "null") add("default = ${default.json}")
                if (description.isNotEmpty()) add("description = ${SourceDefaults.literal(description)}")
            }
            return "OpenUIProp.of(${SourceDefaults.literal(name)}, ${type.propType}${extra.joinToString("") { ", $it" }})"
        }
    }

    /** A plain data class: `{a: string, b?: number}`. Its fields may hold components when it is a prop (not inside a list). */
    class Object(val decl: KSClassDeclaration, val fields: List<Field>) : TypeModel() {
        override val kotlin: String = decl.qualifiedName!!.asString()
        override val basePropType: String get() = "OpenUIPropType.ObjectOf(listOf(${fields.joinToString { it.decl() }}))"
        override val holdsComponents: Boolean get() = fields.any { it.type.holdsComponents }
    }

    /**
     * One case of a union: a value class [decl] whose constructor property [property] holds a [type]
     * (a component, a value, another union), or, with [property] null, a data class case: [type] is the
     * case's own [Object].
     */
    class Case(val decl: KSClassDeclaration, val property: String?, val type: TypeModel) {
        val kotlin: String = decl.qualifiedName!!.asString()
    }

    /**
     * A sealed interface of cases: `A | string | {a: number}`, in declaration order; a case holding a
     * union adds its cases in place. One case is that case's type, no union (Swift's one-case enum):
     * `@OpenUIName("Color") sealed interface Color { V(val v: String) }` is lang-core
     * `tagSchemaId(z.string(), "Color")`.
     */
    class Union(val decl: KSClassDeclaration, val cases: List<Case>) : TypeModel() {
        override val kotlin: String = decl.qualifiedName!!.asString()

        /** The types the model may write, nested unions flattened, in order. */
        val leaves: List<TypeModel> get() = cases.flatMap { c -> (c.type as? Union)?.takeIf { it.promptName == null }?.leaves ?: listOf(c.type) }

        override val basePropType: String get() {
            val l = leaves
            if (l.size == 1) return l[0].propType
            // Only components and models: one component prop of several names (`A | B`, zod z.union of refs).
            val names = l.mapNotNull { (it as? Element)?.leafName }
            if (names.size == l.size) return "OpenUIPropType.Component(listOf(${names.joinToString { SourceDefaults.literal(it) }}))"
            return "OpenUIPropType.Union(listOf(${l.joinToString { it.propType }}))"
        }
        override val holdsComponents: Boolean get() = leaves.any { it.holdsComponents }

        /** True when every case draws: components, or unions of components (`it()` draws any of them). */
        val drawsAll: Boolean get() = cases.all { c -> c.property != null && (c.type is Component || (c.type as? Union)?.drawsAll == true) }
    }

    /**
     * What the model writes as an element by name ([leafName]): a component or a model. Read from a
     * slot's child with [of] (`<generated>.of(ctx, child)`, null while a required prop is missing).
     */
    abstract class Element(val leafName: String, override val kotlin: String, val of: String) : TypeModel() {
        override val basePropType: String get() = "OpenUIPropType.Component(listOf(${SourceDefaults.literal(leafName)}))"
        override val holdsComponents: Boolean get() = true
    }

    /** A generated `<Name>Component` class: one drawn component of type [component]. */
    class Component(val component: String, kotlin: String) : Element(component, kotlin, "$kotlin.of") {
    }

    /** An `@OpenUIModel` data class [kotlin] (named [name] in the prompt), read through its generated [definition]. */
    class Model(val name: String, kotlin: String, val definition: String) : Element(name, kotlin, "$definition.of") {
    }

    /** A `data object` case of a union: exactly the string [value] (`@OpenUIName`, else its name) (zod `z.literal`). */
    class Literal(val decl: KSClassDeclaration, val value: String) : TypeModel() {
        override val kotlin: String = decl.qualifiedName!!.asString()
        override val basePropType: String get() = "OpenUIPropType.Literal(OpenUIValue.of(${SourceDefaults.literal(value)}))"
    }

    /** `OpenUIValue`: any value. */
    object AnyValue : TypeModel() {
        override val kotlin: String = "com.openui.lang.OpenUIValue"
        override val basePropType: String get() = "OpenUIPropType.AnyValue"
    }

    /** A default as the generated code passes it ([kotlin]) and as the schema shows it ([json], a Kotlin expression of an OpenUIValue or a factory argument). */
    class Default(val kotlin: String, val json: String)
}

/**
 * Writes the read and write code of [TypeModel]s for one generated file: private helper functions
 * (`__openui_read_N`, `__openui_write_N`), each written once per type. [propText]: the file reads component props,
 * where a union with a String case reads a number or boolean as text; a function's, action's or tool's arguments do not
 * (react hands those to the function as written).
 */
internal class Codecs(private val propText: Boolean) {
    private val helpers = StringBuilder()
    private val names = HashMap<String, String>()
    private var next = 0

    /** The helper functions to append to the file. */
    fun code(): String = helpers.toString()

    /** A helper named once per [key]; [make] writes it. */
    fun helper(key: String, make: (name: String) -> String): String {
        names[key]?.let { return it }
        val name = "__openui_${key.substringBefore(':')}_${next++}"
        names[key] = name
        helpers.append(make(name)).append('\n')
        return name
    }

    /** An expression reading [v] (an OpenUIValue, not null) as the type, or null when it is not one. Components read as null. */
    fun read(t: TypeModel, v: String): String = when (t) {
        is TypeModel.Scalar -> when (t.simple) {
            "String" -> "$v.stringOrNull()"
            "Boolean" -> "$v.boolOrNull()"
            "Double" -> "$v.numberOrNull()?.takeIf { it.isFinite() }"
            "Float" -> "$v.numberOrNull()?.takeIf { it.isFinite() }?.toFloat()"
            "Int" -> "$v.numberOrNull()?.takeIf { it.isFinite() }?.let { kotlin.math.floor(it + 0.5).toInt() }"
            else -> "$v.numberOrNull()?.takeIf { it.isFinite() }?.let { kotlin.math.floor(it + 0.5).toLong() }"
        }
        is TypeModel.Enum -> "when ($v.stringOrNull()) { " + t.entries.joinToString("; ") { e -> "${SourceDefaults.literal(t.wireOf(e))} -> ${t.kotlin}.${quoteName(e)}" } + "; else -> null }"
        is TypeModel.IntEnum -> "when ($v.numberOrNull()) { " + t.entries.zip(t.values).joinToString("; ") { (e, n) -> "${n.toDouble()} -> ${t.kotlin}.${quoteName(e)}" } + "; else -> null }"
        is TypeModel.AnyValue -> "$v.takeUnless { it.isNull }"
        is TypeModel.Element -> "null"
        is TypeModel.Literal -> "(if ($v.stringOrNull() == ${SourceDefaults.literal(t.value)}) ${t.kotlin} else null)"
        else -> "${reader(t)}($v)"
    }

    /** A helper `(OpenUIValue) -> T?` for a list, map, object or union. */
    private fun reader(t: TypeModel): String = helper("read:${t.kotlin}") { name ->
        when (t) {
            // Nullable items: null stays in place (a gap), and an item of another type fails the list (as zod).
            is TypeModel.ListOf -> if (t.itemNullable) "private fun $name(v: OpenUIValue): ${t.kotlin}? {\n" +
                "    val items = (v as? OpenUIArray)?.items ?: return null\n" +
                "    val out = ArrayList<${t.itemKotlin}>(items.size)\n" +
                "    for (x in items) out.add(if (x.isNull) null else (${read(t.item, "x")} ?: return null))\n" +
                "    return ${t.wrap("out")}\n}\n"
            // `any` items keep their nulls (`List<OpenUIValue>`, `any[]`: react hands the array over as written).
            else if (t.item is TypeModel.AnyValue) "private fun $name(v: OpenUIValue): ${t.kotlin}? = (v as? OpenUIArray)?.items?.toList()" +
                (if (t.immutable) "?.let { l -> ${t.wrap("l")} }" else "") + "\n"
            else "private fun $name(v: OpenUIValue): ${t.kotlin}? = (v as? OpenUIArray)?.items?.mapNotNull { x -> ${read(t.item, "x")} }" +
                (if (t.immutable) "?.let { l -> ${t.wrap("l")} }" else "") + "\n"
            is TypeModel.MapOf -> "private fun $name(v: OpenUIValue): ${t.kotlin}? {\n" +
                "    val o = v as? OpenUIObject ?: return null\n" +
                "    val m = LinkedHashMap<kotlin.String, ${t.value.kotlin}>()\n" +
                "    for (k in o.keys) { val x = o[k]?.takeUnless { it.isNull } ?: continue; m[k] = ${read(t.value, "x")} ?: continue }\n" +
                (if (t.immutable) "    return kotlinx.collections.immutable.persistentMapOf<kotlin.String, ${t.value.kotlin}>().putAll(m)\n}\n" else "    return m\n}\n")
            is TypeModel.Object -> objectReader(name, t.kotlin, t.fields, "v: OpenUIValue", "v as? OpenUIObject ?: return null")
            is TypeModel.Union -> "private fun $name(v: OpenUIValue): ${t.kotlin}? {\n" + unionValueCases(t, "v") + "    return null\n}\n"
            else -> error("no reader for $t")
        }
    }

    /** The statements trying each value case (not components) of [u] in order: `...?.let { return Case(it) }`. */
    fun unionValueCases(u: TypeModel.Union, v: String): String = u.cases.filter { !it.type.holdsComponents }.joinToString("") { c ->
        if (c.property == null) "    ${readCase(c.type, v)}?.let { return it }\n"
        else "    ${readCase(c.type, v)}?.let { return ${c.kotlin}(it) }\n"
    } + u.cases.firstOrNull { c -> propText && c.property != null && (c.type as? TypeModel.Scalar)?.simple == "String" }?.let { c ->
        // A prop: no case fits a number or boolean, so the String case reads it as text (JavaScript String(x)).
        "    if ($v.numberOrNull() != null || $v.boolOrNull() != null) return ${c.kotlin}($v.toJsString())\n"
    }.orEmpty()

    /**
     * [read] for a union case: a list reads only when each of its items does (the case fits whole, as zod), so
     * `[1, 2]` is not a `List<String>` case read as empty but the next case. Null items are skipped, as [read] does.
     */
    fun readCase(t: TypeModel, v: String): String =
        if (t is TypeModel.ListOf && !t.itemNullable && t.item !is TypeModel.AnyValue && !t.holdsComponents) "${exactListReader(t)}($v)" else read(t, v)

    private fun exactListReader(t: TypeModel.ListOf): String = helper("exact:${t.kotlin}") { name ->
        "private fun $name(v: OpenUIValue): ${t.kotlin}? {\n" +
            "    val items = (v as? OpenUIArray)?.items ?: return null\n" +
            "    val out = ArrayList<${t.itemKotlin}>(items.size)\n" +
            "    for (x in items) if (!x.isNull) out.add(${readCase(t.item, "x")} ?: return null)\n" +
            "    return ${t.wrap("out")}\n}\n"
    }

    /**
     * A reader of an object from its fields (also an action's or tool's params): absent or null fields
     * read their default, null when nullable, else the whole object is null.
     */
    fun objectReader(name: String, type: String, fields: List<TypeModel.Field>, param: String, open: String): String {
        val sb = StringBuilder("private fun $name($param): $type? {\n    val o = $open\n")
        for (f in fields) {
            val raw = "o[${SourceDefaults.literal(f.name)}]?.takeUnless { it.isNull }"
            sb.append("    val ${local(f.kotlinName)} = $raw?.let { x -> ${read(f.type, "x")} }${elvis(fallback(f, "return null"))}\n")
        }
        sb.append("    return $type(").append(fields.joinToString(", ") { "${quoteName(it.kotlinName)} = ${local(it.kotlinName)}" }).append(")\n}\n")
        return sb.toString()
    }

    /** ` ?: [fallback]`, or nothing for a null fallback (a nullable read is already null). */
    fun elvis(fallback: String): String = if (fallback == "null") "" else " ?: $fallback"

    /** The value of an absent field: its default, null when nullable, else [missing]. */
    fun fallback(f: TypeModel.Field, missing: String): String = when {
        f.default != null && f.default.kotlin != "null" -> f.default.kotlin
        f.nullable -> "null"
        else -> missing
    }

    /** An expression writing [x] (a non-null value of the type) as an OpenUIValue. Components write NULL. */
    fun write(t: TypeModel, x: String): String = when (t) {
        is TypeModel.Scalar -> if (t.isNumber && t.simple != "Double") "OpenUIValue.of($x.toDouble())" else "OpenUIValue.of($x)"
        is TypeModel.Enum -> if (t.wire == t.entries) "OpenUIValue.of($x.name)"
            else "OpenUIValue.of(when ($x) { " + t.entries.joinToString("; ") { e -> "${t.kotlin}.${quoteName(e)} -> ${SourceDefaults.literal(t.wireOf(e))}" } + " })"
        is TypeModel.IntEnum -> "OpenUIValue.of(when ($x) { " + t.entries.zip(t.values).joinToString("; ") { (e, n) -> "${t.kotlin}.${quoteName(e)} -> ${n.toDouble()}" } + " })"
        is TypeModel.AnyValue -> x
        is TypeModel.Element -> "OpenUIValue.NULL"
        is TypeModel.Literal -> "OpenUIValue.of(${SourceDefaults.literal(t.value)})"
        else -> "${writer(t)}($x)"
    }

    private fun writer(t: TypeModel): String = helper("write:${t.kotlin}") { name ->
        when (t) {
            is TypeModel.ListOf -> "private fun $name(x: ${t.kotlin}): OpenUIValue = OpenUIArray(x.map { i -> " +
                (if (t.itemNullable) "if (i == null) OpenUIValue.NULL else ${write(t.item, "i")}" else write(t.item, "i")) + " })\n"
            is TypeModel.MapOf -> "private fun $name(x: ${t.kotlin}): OpenUIValue = OpenUIObject.of(*x.entries.map { e -> e.key to ${write(t.value, "e.value")} }.toTypedArray())\n"
            is TypeModel.Object -> "private fun $name(x: ${t.kotlin}): OpenUIValue = OpenUIObject.of(*listOfNotNull(" +
                t.fields.joinToString(", ") { f ->
                    val get = "x.${quoteName(f.kotlinName)}"
                    if (f.nullable) "$get?.let { v -> ${SourceDefaults.literal(f.name)} to ${write(f.type, "v")} }" else "${SourceDefaults.literal(f.name)} to ${write(f.type, get)}"
                } + ").toTypedArray())\n"
            is TypeModel.Union -> "private fun $name(x: ${t.kotlin}): OpenUIValue = when (x) {\n" +
                t.cases.joinToString("") { c ->
                    if (c.property == null) "    is ${c.kotlin} -> ${write(c.type, "x")}\n"
                    else "    is ${c.kotlin} -> ${write(c.type, "x.${quoteName(c.property)}")}\n"
                } + "}\n"
            else -> error("no writer for $t")
        }
    }

    /** The type's empty value (what a binding reads while there is none), as a Kotlin expression; null for a type without one. */
    fun empty(t: TypeModel, nullable: Boolean): String? = when {
        nullable -> "null"
        t is TypeModel.Scalar -> when (t.simple) { "String" -> "\"\""; "Boolean" -> "false"; "Double" -> "0.0"; "Float" -> "0f"; "Long" -> "0L"; else -> "0" }
        t is TypeModel.Enum -> t.entries.firstOrNull()?.let { "${t.kotlin}.${quoteName(it)}" }
        t is TypeModel.IntEnum -> t.entries.firstOrNull()?.let { "${t.kotlin}.${quoteName(it)}" }
        t is TypeModel.ListOf -> t.wrap("emptyList<${t.itemKotlin}>()")
        t is TypeModel.MapOf -> if (t.immutable) "kotlinx.collections.immutable.persistentMapOf<kotlin.String, ${t.value.kotlin}>()" else "emptyMap<kotlin.String, ${t.value.kotlin}>()"
        t is TypeModel.AnyValue -> "OpenUIValue.NULL"
        else -> null
    }

    companion object {
        fun local(name: String): String = "__openui_f_$name"
        fun quoteName(name: String): String = if (name in KEYWORDS || !name.all { it.isLetterOrDigit() || it == '_' } || name.firstOrNull()?.isDigit() == true) "`$name`" else name
        private val KEYWORDS = setOf("as", "break", "class", "continue", "do", "else", "false", "for", "fun", "if", "in", "interface", "is",
            "null", "object", "package", "return", "super", "this", "throw", "true", "try", "typealias", "typeof", "val", "var", "when", "while")
    }
}
