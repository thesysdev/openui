// LibrarySpec generation and merge (react-lang library.ts: toJSONSchema / toSpec / prompt), and
// the parser library built from it (lang Library.fromSpec).
package dev.openui.compose

import dev.openui.lang.Library
import dev.openui.lang.OpenUIException
import dev.openui.lang.PropArray
import dev.openui.lang.PropObject
import dev.openui.lang.PropValue

/** The spec of one library and the parser built from it. */
internal class BuiltSpec(val spec: OpenUIObject, val lang: LangLibrary, val propNames: Map<String, List<String>>)

private fun str(s: String): OpenUIValue = PropValue.of(s)
private fun obj(vararg entries: Pair<String, OpenUIValue>): OpenUIObject = PropObject(entries.asList())
private fun obj(entries: List<Pair<String, OpenUIValue>>): OpenUIObject = PropObject(entries)
private fun arr(items: List<OpenUIValue>): OpenUIArray = PropArray(items)

/** [o] with [key] set to [value] (kept in place when present, appended otherwise). */
private fun with(o: OpenUIObject, key: String, value: OpenUIValue): OpenUIObject {
    val entries = o.keys.map { it to o[it]!! }.toMutableList()
    val i = entries.indexOfFirst { it.first == key }
    if (i >= 0) entries[i] = key to value else entries.add(key to value)
    return obj(entries)
}

private fun ref(name: String): OpenUIValue = obj("\$ref" to str("#/\$defs/$name"))

/** [o] with [key] set to [value]: in place when present, else inserted before [before] (appended when that is absent). */
private fun withBefore(o: OpenUIObject, key: String, value: OpenUIValue, before: String): OpenUIObject {
    if (o[key] != null) return with(o, key, value)
    val entries = o.keys.map { it to o[it]!! }.toMutableList()
    val i = entries.indexOfFirst { it.first == before }
    if (i >= 0) entries.add(i, key to value) else entries.add(key to value)
    return obj(entries)
}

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
    is OpenUIPropType.IntChoice -> obj("anyOf" to arr(type.values.map { obj("type" to str("number"), "const" to PropValue.of(it.toDouble())) }))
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

/** Whether [type] takes an action plan, at any depth. */
private fun usesAction(type: OpenUIPropType, depth: Int = 0): Boolean = depth <= 32 && when (type) {
    OpenUIPropType.Action -> true
    is OpenUIPropType.ArrayOf -> usesAction(type.item, depth + 1)
    is OpenUIPropType.Record -> usesAction(type.value, depth + 1)
    is OpenUIPropType.Union -> type.types.any { usesAction(it, depth + 1) }
    is OpenUIPropType.ObjectOf -> type.fields.any { usesAction(it.type, depth + 1) }
    is OpenUIPropType.Named -> usesAction(type.type, depth + 1)
    is OpenUIPropType.Nullable -> usesAction(type.type, depth + 1)
    else -> false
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
    entries.add("additionalProperties" to PropValue.of(false))
    if (withId != null) entries.add("id" to str(withId))
    if (!description.isNullOrEmpty()) entries.add("description" to str(description))
    return obj(entries)
}

/**
 * The prompt type of one prop type (lang-core signature.ts resolveBaseType). An array's item is
 * parenthesized only when it is a zod union itself (a [OpenUIPropType.Union], or a
 * [OpenUIPropType.Component] of several names): `(a | b)[]`, `(a | b)[][]`, `"x" | "y"[]` (an
 * enum), `{a: string, b?: "x" | "y"}[]`.
 */
internal fun signatureType(type: OpenUIPropType): String = when (type) {
    OpenUIPropType.Text -> "string"
    OpenUIPropType.Number -> "number"
    OpenUIPropType.Bool -> "boolean"
    OpenUIPropType.AnyValue -> "any"
    OpenUIPropType.Action -> "ActionExpression"
    is OpenUIPropType.Choice -> type.values.joinToString(" | ") { "\"$it\"" }
    is OpenUIPropType.Component -> type.names.joinToString(" | ")
    is OpenUIPropType.ArrayOf -> {
        val item = signatureType(type.item)
        if (isZodUnion(type.item)) "($item)[]" else "$item[]"
    }
    is OpenUIPropType.ObjectOf -> type.fields.joinToString(", ", "{", "}") { "${it.name}${if (isOptional(it)) "?" else ""}: ${fieldType(it)}" }
    is OpenUIPropType.Union -> type.types.joinToString(" | ") { signatureType(it) }
    is OpenUIPropType.Record -> "Record<string, ${signatureType(type.value)}>"
    is OpenUIPropType.IntChoice -> type.values.joinToString(" | ")
    is OpenUIPropType.Named -> type.name
    is OpenUIPropType.Nullable -> signatureType(type.type)
    // lang-core: a string literal in quotes, anything else as JavaScript String(v).
    is OpenUIPropType.Literal -> type.value.stringOrNull()?.let { "\"$it\"" } ?: type.value.toJsString()
}

/** lang-core getUnionOptions: the types zod builds as `z.union` (a named one too: `(Node)[]`). */
private fun isZodUnion(type: OpenUIPropType): Boolean =
    (type is OpenUIPropType.Named && isZodUnion(type.type)) || (type is OpenUIPropType.Nullable && isZodUnion(type.type)) || type is OpenUIPropType.Union || (type is OpenUIPropType.Component && type.names.size > 1) ||
        (type is OpenUIPropType.IntChoice && type.values.size > 1)

/** lang-core isOptionalType: optional, a default (zod `.default()`) or nullable (zod `.nullable()`), though the schema requires it. */
private fun isOptional(p: OpenUIProp): Boolean = !p.required || p.default != null || p.type is OpenUIPropType.Nullable

/** lang-core resolveTypeAnnotation: a `reactive()` prop prints as `$binding<T>`. */
private fun fieldType(p: OpenUIProp): String = signatureType(p.type).let { if (p.bindable) "\$binding<$it>" else it }

/** `Name(a: string, b?: number, ...)`. */
internal fun signatureOf(c: OpenUIComponentDefinition): String = signatureOf(c.name, c.props)

private fun signatureOf(name: String, props: List<OpenUIProp>): String = props.joinToString(", ", "$name(", ")") { p ->
    "${p.name}${if (isOptional(p)) "?" else ""}: ${fieldType(p)}"
}

/** lang-core's ActionExpression definition (the action plans a prop of type [OpenUIPropType.Action] takes). */
private fun actionExpressionDef(): OpenUIObject {
    val no = PropValue.of(false)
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

/** Builds the library spec from [components] (react-lang library.toSpec). */
internal fun buildSpec(
    components: List<OpenUIComponentDefinition>,
    root: String,
    groups: List<OpenUIComponentGroup> = emptyList(),
    functionDefs: List<OpenUIFunctionDefinition> = emptyList(),
    actionDefs: List<OpenUIActionDefinition<*>> = emptyList(),
    toolDefs: List<OpenUIToolDefinition<*, *>> = emptyList(),
): BuiltSpec {
    // react-lang toJSONSchema lists ActionExpression only when a prop takes an action.
    val takesActions = components.any { c -> c.props.any { usesAction(it.type) } }
    var spec: OpenUIObject = run {
        val head = ArrayList<Pair<String, OpenUIValue>>()
        head.add("root" to str(root))
        head.add("components" to obj())
        // react-lang toSpec: componentGroups after components, each {name, components, notes?}.
        if (groups.isNotEmpty()) head.add("componentGroups" to arr(groups.map { g ->
            obj(listOf("name" to str(g.name), "components" to arr(g.components.map(::str))) +
                (if (g.notes.isEmpty()) emptyList() else listOf("notes" to arr(g.notes.map(::str)))))
        }))
        obj(head + listOf("schema" to obj(
            "\$schema" to str("https://json-schema.org/draft/2020-12/schema"), "type" to str("object"),
            "properties" to obj(), "required" to arr(emptyList()), "additionalProperties" to PropValue.of(false),
            "\$defs" to if (takesActions) obj("ActionExpression" to actionExpressionDef()) else obj(),
        )))
    }
    var specComponents = spec["components"] as? PropObject ?: obj()
    var schema = spec["schema"] as? PropObject ?: obj()
    var defs = schema["\$defs"] as? PropObject ?: obj()
    var properties = schema["properties"] as? PropObject ?: obj()
    for (c in components) {
        defs = with(defs, c.name, objectSchema(c.props, c.name, c.description))
        val signature = signatureOf(c)
        // react-lang toSpec: {signature, description} for every component, "" included.
        val entry = obj("signature" to str(signature), "description" to str(c.description))
        specComponents = with(specComponents, c.name, entry)
        properties = with(properties, c.name, ref(c.name))
        // zod z.object of every component: each one is a required property.
        val req = (schema["required"] as? PropArray)?.items.orEmpty()
        if (req.none { (it as? PropValue.Str)?.value == c.name }) schema = with(schema, "required", arr(req + str(c.name)))
    }
    // Named types (lang-core tagSchemaId): their schema under the name, with its `id`.
    val named = LinkedHashMap<String, OpenUIPropType>()
    for (c in components) for (p in c.props) namedTypes(p.type, named)
    for (f in functionDefs) { for (p in f.params) namedTypes(p.type, named); f.returns?.let { namedTypes(it, named) } }
    for (a in actionDefs) for (p in a.params) namedTypes(p.type, named)
    for ((name, type) in named) if (defs[name] == null) defs = with(defs, name, with(schemaOf(type), "id", str(name)))
    if (defs["ActionExpression"] == null && takesActions) defs = with(defs, "ActionExpression", actionExpressionDef())
    schema = with(with(schema, "properties", properties), "\$defs", defs)
    // react-lang toSpec: `functions` and `actions` ({signature, description}) before `schema`, and their
    // JSON schemas ({description, params, returns?}) after the schema's `$defs`.
    if (functionDefs.isNotEmpty()) {
        if (spec["functions"] == null) spec = withBefore(spec, "functions", obj(functionDefs.map { f ->
            f.name to obj("signature" to str(signatureOf(f.name, f.params) + (f.returns?.let { " → " + signatureType(it) } ?: "")), "description" to str(f.description))
        }), "schema")
        if (schema["functions"] == null) schema = with(schema, "functions", obj(functionDefs.map { f ->
            f.name to obj(listOf("description" to str(f.description), "params" to objectSchema(f.params, null, null)) +
                (f.returns?.let { listOf("returns" to schemaOf(it)) } ?: emptyList()))
        }))
    }
    if (actionDefs.isNotEmpty()) {
        if (spec["actions"] == null) spec = withBefore(spec, "actions", obj(actionDefs.map { a ->
            a.name to obj("signature" to str(signatureOf(a.name, a.params)), "description" to str(a.description))
        }), "schema")
        if (schema["actions"] == null) schema = with(schema, "actions", obj(actionDefs.map { a ->
            a.name to obj("description" to str(a.description), "params" to objectSchema(a.params, null, null))
        }))
    }
    spec = with(with(spec, "components", specComponents), "schema", schema)
    if (spec["root"] == null) spec = with(spec, "root", str(root))
    // lang-core ToolSpec list (promptOptions.tools), after the schema.
    if (toolDefs.isNotEmpty() && spec["tools"] == null) spec = with(spec, "tools", arr(toolDefs.map(::toolSpec)))
    val impls = HashMap<String, OpenUIFunctionImpl>()
    for (f in functionDefs) impls[f.name] = f.implementation
    val lang = try {
        Library.fromSpec(spec, impls)
    } catch (e: OpenUIException) {
        throw OpenUILibraryException("Library spec rejected: ${e.error.message}")
    }
    return BuiltSpec(spec, lang, components.associate { c -> c.name to c.props.map { it.name } })
}
