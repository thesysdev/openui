// LibrarySpec generation (react-lang library.ts: toJSONSchema / toSpec / prompt), and the parser
// library built from it (lang Library.fromSpec).
package com.openui.compose

import com.openui.lang.Library
import com.openui.lang.OpenUIException
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIFunctionImpl

/** The spec of one library and the parser built from it. */
internal class BuiltSpec(val spec: OpenUIObject, val lang: LangLibrary, val propNames: Map<String, List<String>>)

private fun str(s: String): OpenUIValue = OpenUIValue.of(s)
private fun obj(vararg entries: Pair<String, OpenUIValue>): OpenUIObject = OpenUIObject(entries.asList())
private fun obj(entries: List<Pair<String, OpenUIValue>>): OpenUIObject = OpenUIObject(entries)
private fun arr(items: List<OpenUIValue>): OpenUIArray = OpenUIArray(items)

private fun ref(name: String): OpenUIValue = obj("\$ref" to str("#/\$defs/$name"))

/** The JSON schema of one prop type (zod-to-json-schema as react-lang emits it). */
internal fun schemaOf(type: OpenUIPropType): OpenUIObject = when (type) {
    OpenUIPropType.Text -> obj("type" to str("string"))
    OpenUIPropType.Number -> obj("type" to str("number"))
    OpenUIPropType.Bool -> obj("type" to str("boolean"))
    OpenUIPropType.AnyValue -> obj()
    OpenUIPropType.Action -> obj("\$ref" to str("#/\$defs/ActionExpression"))
    is OpenUIPropType.Choice -> obj("type" to str("string"), "enum" to arr(type.values.map(::str)))
    is OpenUIPropType.Component ->
        if (type.names.size == 1) obj("\$ref" to str("#/\$defs/${type.names[0]}"))
        else obj("anyOf" to arr(type.names.map(::ref)))
    is OpenUIPropType.ArrayOf -> obj("type" to str("array"), "items" to schemaOf(type.item))
    is OpenUIPropType.ObjectOf -> objectSchema(type.fields, withId = null, description = null)
    is OpenUIPropType.Union -> obj("anyOf" to arr(type.types.map(::schemaOf)))
    is OpenUIPropType.Record -> obj("type" to str("object"), "propertyNames" to obj("type" to str("string")), "additionalProperties" to schemaOf(type.value))
    is OpenUIPropType.IntChoice -> obj("anyOf" to arr(type.values.map { obj("type" to str("number"), "const" to OpenUIValue.of(it.toDouble())) }))
    is OpenUIPropType.Named -> obj("\$ref" to str("#/\$defs/${type.name}"))
    is OpenUIPropType.Nullable -> obj("anyOf" to arr(listOf(schemaOf(type.type), obj("type" to str("null")))))
    is OpenUIPropType.Literal -> obj("type" to str(literalType(type.value)), "const" to type.value)
}

/** The JSON schema type of a literal (zod-to-json-schema): `string`, `number`, `boolean` or `null`. */
private fun literalType(v: OpenUIValue): String = when {
    v.isNull -> "null"
    v.stringOrNull() != null -> "string"
    v.numberOrNull() != null -> "number"
    else -> "boolean"
}

/** The named types in [type] (outermost first), each once by name, for `$defs`. */
private fun namedTypes(type: OpenUIPropType, out: LinkedHashMap<String, OpenUIPropType>, depth: Int = 0) {
    if (depth > 32) return
    when (type) {
        is OpenUIPropType.Named -> { if (out.putIfAbsent(type.name, type.type) == null) namedTypes(type.type, out, depth + 1) }
        is OpenUIPropType.ArrayOf -> namedTypes(type.item, out, depth + 1)
        is OpenUIPropType.Record -> namedTypes(type.value, out, depth + 1)
        is OpenUIPropType.Union -> type.types.forEach { namedTypes(it, out, depth + 1) }
        is OpenUIPropType.ObjectOf -> type.fields.forEach { namedTypes(it.type, out, depth + 1) }
        is OpenUIPropType.Nullable -> namedTypes(type.type, out, depth + 1)
        else -> Unit
    }
}

/** A prop's schema: zod-to-json-schema puts `default` before the type's own keys. */
private fun propSchema(p: OpenUIProp): OpenUIObject {
    val s = schemaOf(p.type)
    val d = p.default
    val described = p.description.isNotEmpty()
    if (d == null && !described) return s
    val head = ArrayList<Pair<String, OpenUIValue>>(1)
    if (d != null) head.add("default" to d)
    val body = s.keys.map { it to s[it]!! }
    // zod `.describe(text)`: "description" after the type's own keys.
    return obj(head + body + (if (described) listOf("description" to str(p.description)) else emptyList()))
}

private fun objectSchema(fields: List<OpenUIProp>, withId: String?, description: String?): OpenUIObject {
    val entries = ArrayList<Pair<String, OpenUIValue>>()
    entries.add("type" to str("object"))
    entries.add("properties" to obj(fields.map { it.name to propSchema(it) }))
    val required = fields.filter { it.required }.map { str(it.name) }
    if (required.isNotEmpty()) entries.add("required" to arr(required))
    entries.add("additionalProperties" to OpenUIValue.of(false))
    if (withId != null) entries.add("id" to str(withId))
    if (!description.isNullOrEmpty()) entries.add("description" to str(description))
    return obj(entries)
}

/**
 * The prompt type of one prop type (lang-core signature.ts resolveTypeAnnotation). An array's item is
 * parenthesized when its text has a top-level `|`: `(a | b)[]`, `("x" | "y")[]` (an enum),
 * `(number | null)[]`, but `Node[]` (a named union) and `{a: string, b?: "x" | "y"}[]`.
 * [inline]: a named type prints as its type, not its name (function and action signatures).
 */
internal fun signatureType(type: OpenUIPropType, inline: Boolean = false): String = when (type) {
    OpenUIPropType.Text -> "string"
    OpenUIPropType.Number -> "number"
    OpenUIPropType.Bool -> "boolean"
    OpenUIPropType.AnyValue -> "any"
    OpenUIPropType.Action -> "ActionExpression"
    is OpenUIPropType.Choice -> type.values.joinToString(" | ") { str(it).toJson() }
    is OpenUIPropType.Component -> type.names.joinToString(" | ")
    is OpenUIPropType.ArrayOf -> {
        val item = signatureType(type.item, inline)
        if (hasTopLevelUnion(item)) "($item)[]" else "$item[]"
    }
    is OpenUIPropType.ObjectOf -> type.fields.joinToString(", ", "{", "}") { param(it, inline) }
    is OpenUIPropType.Union -> type.types.joinToString(" | ") { signatureType(it, inline) }
    is OpenUIPropType.Record -> "Record<string, ${signatureType(type.value, inline)}>"
    is OpenUIPropType.IntChoice -> type.values.joinToString(" | ")
    is OpenUIPropType.Named -> if (inline) signatureType(type.type, true) else type.name
    is OpenUIPropType.Nullable -> orNull(signatureType(type.type, inline))
    // lang-core: a literal value as JSON.
    is OpenUIPropType.Literal -> type.value.toJson()
}

/** lang-core: `T | null` for a nullable type, unless it is `any` or already ends in `null`. */
private fun orNull(type: String): String =
    if (type == "any" || type == "null" || type.endsWith(" | null")) type else "$type | null"

/** lang-core hasTopLevelUnion: `a | b` outside quotes and brackets, so an array of it needs parentheses. */
private fun hasTopLevelUnion(type: String): Boolean {
    var depth = 0
    var quoted = false
    var i = 0
    while (i < type.length) {
        val ch = type[i]
        if (quoted) {
            if (ch == '\\') i++ else if (ch == '"') quoted = false
        } else when (ch) {
            '"' -> quoted = true
            '(', '{', '[', '<' -> depth++
            ')', '}', ']', '>' -> depth--
            '|' -> if (depth == 0) return true
        }
        i++
    }
    return false
}

/** lang-core: `?` when the prop may be left out (optional or with a default, zod `.default()`); a nullable prop may still be required. */
private fun isOptional(p: OpenUIProp): Boolean = !p.required || p.default != null

/**
 * `name: type`, `name?: type`, and a default as JSON after the type: `cabin?: "a" | "b" = "a"`. A
 * default is a constant and the outer wrapper (zod `.optional().default()`), so it always prints.
 */
private fun param(p: OpenUIProp, inline: Boolean = false): String =
    "${key(p.name)}${if (isOptional(p)) "?" else ""}: ${fieldType(p, inline)}${p.default?.let { " = " + it.toJson() } ?: ""}"

/** lang-core key: a prop name that is not an identifier is JSON-quoted (`"aria-label"`). */
private fun key(name: String): String = if (IDENTIFIER.matches(name)) name else str(name).toJson()

private val IDENTIFIER = Regex("[A-Za-z_$][A-Za-z0-9_$]*")

/** lang-core resolveTypeAnnotation: a `reactive()` prop prints as `$binding<T>`. */
private fun fieldType(p: OpenUIProp, inline: Boolean): String = signatureType(p.type, inline).let { if (p.bindable) "\$binding<$it>" else it }

/** `Name(a: string, b?: number, ...)`. */
internal fun signatureOf(c: OpenUIComponentDefinition): String = signatureOf(c.name, c.props)

/** [inline]: named types print inline (function and action signatures, as their JSON schema). */
private fun signatureOf(name: String, props: List<OpenUIProp>, inline: Boolean = false): String =
    props.joinToString(", ", "$name(", ")") { param(it, inline) }

/** lang-core's ActionExpression definition (the action plans a prop of type [OpenUIPropType.Action] takes). */
private fun actionExpressionDef(): OpenUIObject {
    val no = OpenUIValue.of(false)
    return obj(
        "anyOf" to arr(listOf(
            obj("type" to str("object"), "properties" to obj("type" to obj("type" to str("string"), "const" to str("open_url")), "url" to obj("type" to str("string"))),
                "required" to arr(listOf(str("type"), str("url"))), "additionalProperties" to no),
            obj("type" to str("object"), "properties" to obj("type" to obj("type" to str("string"), "const" to str("continue_conversation")), "context" to obj("type" to str("string"))),
                "required" to arr(listOf(str("type"))), "additionalProperties" to no),
            obj("type" to str("object"), "properties" to obj("type" to obj("type" to str("string")),
                "params" to obj("type" to str("object"), "propertyNames" to obj("type" to str("string")), "additionalProperties" to obj())),
                "required" to arr(listOf(str("type"))), "additionalProperties" to no),
        )),
        "id" to str("ActionExpression"),
    )
}

/**
 * lang-core `ToolSpec` of one tool: `{name, description?, inputSchema, outputSchema}`, the schemas
 * inline (no `$ref`) and written as MCP tool schemas are: an argument (or an object field) is required
 * unless it is nullable or has a default, and objects carry no `additionalProperties` (the shared
 * fixture's react-lang spec). A tool without a result has the output schema `{}` (lang-core prints it `→ any`).
 */
internal fun toolSpec(t: OpenUIToolDefinition<*, *>): OpenUIObject {
    val entries = ArrayList<Pair<String, OpenUIValue>>()
    entries.add("name" to str(t.name))
    if (t.description.isNotEmpty()) entries.add("description" to str(t.description))
    entries.add("inputSchema" to toolObjectSchema(t.params))
    entries.add("outputSchema" to (t.returns?.let(::toolSchemaOf) ?: obj()))
    return obj(entries)
}

/** A tool's object schema: `{type, properties, required?}`. */
private fun toolObjectSchema(fields: List<OpenUIProp>): OpenUIObject {
    val entries = ArrayList<Pair<String, OpenUIValue>>()
    entries.add("type" to str("object"))
    entries.add("properties" to obj(fields.map { f ->
        val s = toolSchemaOf(f.type)
        val d = f.default?.takeUnless { it.isNull }
        val described = f.description.isNotEmpty()
        f.name to if (d == null && !described) s else obj((if (d != null) listOf("default" to d) else emptyList()) +
            s.keys.map { it to s[it]!! } + (if (described) listOf("description" to str(f.description)) else emptyList()))
    }))
    val required = fields.filter { it.required && it.default == null }.map { str(it.name) }
    if (required.isNotEmpty()) entries.add("required" to arr(required))
    return obj(entries)
}

/** [schemaOf] for a tool's arguments and result: objects as [toolObjectSchema]. */
private fun toolSchemaOf(type: OpenUIPropType): OpenUIObject = when (type) {
    is OpenUIPropType.ArrayOf -> obj("type" to str("array"), "items" to toolSchemaOf(type.item))
    is OpenUIPropType.ObjectOf -> toolObjectSchema(type.fields)
    is OpenUIPropType.Union -> obj("anyOf" to arr(type.types.map(::toolSchemaOf)))
    is OpenUIPropType.Record -> obj("type" to str("object"), "propertyNames" to obj("type" to str("string")), "additionalProperties" to toolSchemaOf(type.value))
    is OpenUIPropType.Named -> toolSchemaOf(type.type)
    else -> schemaOf(type)
}

/** A named type's definition: its schema with its `id`. */
private fun namedSchema(name: String, type: OpenUIPropType): OpenUIValue = schemaOf(type).let { s -> obj(s.keys.map { it to s[it]!! } + ("id" to str(name))) }

/** Builds the library spec from [components] (react-lang library.toSpec). */
internal fun buildSpec(
    components: List<OpenUIComponentDefinition>,
    root: String,
    groups: List<OpenUIComponentGroup>,
    functionDefs: List<OpenUIFunctionDefinition>,
    actionDefs: List<OpenUIActionDefinition<*>>,
    toolDefs: List<OpenUIToolDefinition<*, *>>,
): BuiltSpec {
    // react-lang toJSONSchema (zod): `$defs` in the order zod first meets each definition, walking the
    // components in library order and each one's props depth-first (a component, ActionExpression or
    // named type right where a prop first refers to it).
    val defs = LinkedHashMap<String, OpenUIValue>()
    val byName = components.associateBy { it.name }
    fun visit(type: OpenUIPropType, depth: Int) {
        if (depth > 32) return
        when (type) {
            OpenUIPropType.Action -> if ("ActionExpression" !in defs) defs["ActionExpression"] = actionExpressionDef()
            is OpenUIPropType.Component -> for (n in type.names) {
                val c = byName[n] ?: continue
                if (c.name in defs) continue
                defs[c.name] = objectSchema(c.props, c.name, c.description)
                for (p in c.props) visit(p.type, depth + 1)
            }
            is OpenUIPropType.Named -> if (type.name !in defs && type.name !in byName) {
                defs[type.name] = namedSchema(type.name, type.type)
                visit(type.type, depth + 1)
            }
            is OpenUIPropType.ArrayOf -> visit(type.item, depth + 1)
            is OpenUIPropType.Record -> visit(type.value, depth + 1)
            is OpenUIPropType.Union -> type.types.forEach { visit(it, depth + 1) }
            is OpenUIPropType.ObjectOf -> type.fields.forEach { visit(it.type, depth + 1) }
            is OpenUIPropType.Nullable -> visit(type.type, depth + 1)
            else -> Unit
        }
    }
    for (c in components) visit(OpenUIPropType.Component(listOf(c.name)), 0)
    val named = LinkedHashMap<String, OpenUIPropType>()
    for (f in functionDefs) { for (p in f.params) namedTypes(p.type, named); f.returns?.let { namedTypes(it, named) } }
    for (a in actionDefs) for (p in a.params) namedTypes(p.type, named)
    for ((name, type) in named) if (name !in defs) defs[name] = namedSchema(name, type)
    // zod z.object of every component: each one is a required property, a $ref to its definition.
    val schema = ArrayList<Pair<String, OpenUIValue>>()
    schema.add("\$schema" to str("https://json-schema.org/draft/2020-12/schema"))
    schema.add("type" to str("object"))
    schema.add("properties" to obj(components.map { it.name to ref(it.name) }))
    schema.add("required" to arr(components.map { str(it.name) }))
    schema.add("additionalProperties" to OpenUIValue.of(false))
    schema.add("\$defs" to obj(defs.toList()))
    // react-lang toSpec: root, components ({signature, description}, "" included), componentGroups
    // ({name, components, notes?}), then `functions` and `actions` ({signature, description}) before
    // `schema`, their JSON schemas ({description, params, returns?}) after the schema's `$defs`.
    val spec = ArrayList<Pair<String, OpenUIValue>>()
    spec.add("root" to str(root))
    spec.add("components" to obj(components.map { c -> c.name to obj("signature" to str(signatureOf(c)), "description" to str(c.description)) }))
    if (groups.isNotEmpty()) spec.add("componentGroups" to arr(groups.map { g ->
        obj(listOf("name" to str(g.name), "components" to arr(g.components.map(::str))) +
            (if (g.notes.isEmpty()) emptyList() else listOf("notes" to arr(g.notes.map(::str)))))
    }))
    if (functionDefs.isNotEmpty()) {
        spec.add("functions" to obj(functionDefs.map { f ->
            f.name to obj("signature" to str(signatureOf(f.name, f.params, inline = true) + (f.returns?.let { " → " + signatureType(it, inline = true) } ?: "")), "description" to str(f.description))
        }))
        schema.add("functions" to obj(functionDefs.map { f ->
            f.name to obj(listOf("description" to str(f.description), "params" to objectSchema(f.params, null, null)) +
                (f.returns?.let { listOf("returns" to schemaOf(it)) } ?: emptyList()))
        }))
    }
    if (actionDefs.isNotEmpty()) {
        spec.add("actions" to obj(actionDefs.map { a ->
            a.name to obj("signature" to str(signatureOf(a.name, a.params, inline = true)), "description" to str(a.description))
        }))
        schema.add("actions" to obj(actionDefs.map { a ->
            a.name to obj("description" to str(a.description), "params" to objectSchema(a.params, null, null))
        }))
    }
    spec.add("schema" to obj(schema))
    // lang-core ToolSpec list (promptOptions.tools), after the schema.
    if (toolDefs.isNotEmpty()) spec.add("tools" to arr(toolDefs.map(::toolSpec)))
    val built = obj(spec)
    val impls = HashMap<String, OpenUIFunctionImpl>()
    for (f in functionDefs) impls[f.name] = f.implementation
    val lang = try {
        Library.fromSpec(built, impls)
    } catch (e: OpenUIException) {
        throw OpenUILibraryException("Library spec rejected: ${e.error.message}")
    }
    return BuiltSpec(built, lang, components.associate { c -> c.name to c.props.map { it.name } })
}
