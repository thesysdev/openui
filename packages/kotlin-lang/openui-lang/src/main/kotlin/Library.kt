package com.openui.lang

/**
 * lang-core functions.ts: DefinedFunction.fn, a host implementation of a library function
 * (`@Name(...)`). It receives the validated args by param name. A thrown [Exception] becomes a
 * runtime error and the call is null.
 */
public fun interface OpenUIFunctionImpl {
    public fun call(args: OpenUIObject): OpenUIValue
}

/**
 * OpenUI Lang for Kotlin: the library a renderer imports (lang-core 1.3: `createLibrary` (JSON part)
 * + `createParser` + `createStreamingParser`). Immutable and shareable across documents and threads;
 * every type in `com.openui.lang` is deeply immutable except [StreamParser] and [Store], which have
 * one owner each.
 *
 * Quick start (run by QuickStartTest):
 * ```
 * val library = Library.fromJson(specJson, functions = mapOf("Upper" to OpenUIFunctionImpl { a ->
 *   val t = a["text"]; OpenUIValue.of(if (t == null || t.isNull) "" else t.toJsString().uppercase()) }))
 * val stream = library.stream()
 * for (delta in deltas) render(stream.push(delta))                 // forgiving partial results
 * val result = stream.finish()                                      // the host ends the stream
 * val store = Store().apply { initialize(result.stateDeclarations, OpenUIObject.Empty) }
 * val errors = ArrayList<OpenUIError>()
 * val tree = result.evaluateRoot(EvaluationContext(state = store.snapshot, reportError = { errors += it }))
 * val binding = tree?.props?.get("value") as? ReactiveAssign        // a $binding prop
 * if (binding != null) store.set(binding.target, result.setValue(binding, OpenUIValue.of("typed"), EvaluationContext(store.snapshot)))
 * val edited = library.parse(mergeStatements(source, patch))       // EDIT
 * ```
 * Re-evaluate after every store change; static subtrees come back as the same instances, so a
 * renderer can skip them by identity. Deviations from lang-core are listed in the README.
 */
public class Library private constructor(
    internal val schema: OpenUIObject?,
    public val rootName: String?,
    internal val paramMap: ParamMap,
    private val bindable: Map<String, Set<String>>,
    internal val functions: Map<String, OpenUIFunctionImpl>,
    /** `schema.functions` (raw JSON Schema, as lang-core's runtime reads it). */
    internal val functionSchemas: OpenUIObject?,
    /** `schema.actions`. */
    internal val actionSchemas: OpenUIObject?,
) {
    internal val enrich: EnrichErrors = EnrichErrors(schema?.get("\$defs") as? OpenUIObject, paramMap.components.keys.toList())

    /** Catalog component names, in `$defs` order. */
    public val componentNames: List<String> = paramMap.components.keys.toList()

    /** A component's positional params in schema order; empty for an unknown name. */
    public fun componentParams(name: String): List<ParamDef> = paramMap.components[name] ?: emptyList()

    /** Whether `prop` of `component` takes a `$binding` (lang-core isReactiveSchema). */
    public fun isBindable(component: String, prop: String): Boolean = bindable[component]?.contains(prop) == true

    /** lang-core createParser(schema).parse. */
    public fun parse(source: String): ParseResult = Parser.parse(source, this)

    /** lang-core createStreamingParser(schema). */
    public fun stream(): StreamParser = StreamParser(this)

    public companion object {
        /**
         * Build from a LibrarySpec value: `{root, components: {Name: {signature, bindable?}}, schema}`.
         * Throws [OpenUIException] when `schema` is not an object.
         */
        public fun fromSpec(spec: OpenUIObject, functions: Map<String, OpenUIFunctionImpl> = emptyMap()): Library {
            val schema = spec["schema"]
            if (schema != null && schema !is OpenUIObject && schema !is OpenUIValue.Null)
                throw OpenUIException(OpenUIError(OpenUIErrorSource.Parser, OpenUIErrorCode.ParseFailed, "Library schema must be an object"))
            val schemaObj = schema as? OpenUIObject
            val root = (spec["root"] as? OpenUIValue.Str)?.value
            val paramMap = ParserSchema.compileSchema(schemaObj)
            val defs = schemaObj?.get("\$defs") as? OpenUIObject
            val components = spec["components"] as? OpenUIObject
            val bindable = HashMap<String, Set<String>>()
            for (name in paramMap.components.keys) {
                val props = ((defs?.get(name) as? OpenUIObject)?.get("properties") as? OpenUIObject) ?: continue
                bindable[name] = bindableProps(name, props, components?.get(name) as? OpenUIObject)
            }
            return Library(schemaObj, root, paramMap, bindable, HashMap(functions),
                schemaObj?.get("functions") as? OpenUIObject, schemaObj?.get("actions") as? OpenUIObject)
        }

        /** [fromSpec] from JSON text. */
        public fun fromJson(json: String, functions: Map<String, OpenUIFunctionImpl> = emptyMap()): Library {
            val spec = OpenUIValue.fromJson(json) as? OpenUIObject
                ?: throw OpenUIException(OpenUIError(OpenUIErrorSource.Parser, OpenUIErrorCode.ParseFailed, "Library JSON must be an object"))
            return fromSpec(spec, functions)
        }

        /**
         * Bindable props of a component: an explicit `bindable` list, else props marked
         * `x-openui-binding: true`, else the one fallback [bindablePropsFromSignature].
         */
        private fun bindableProps(name: String, props: OpenUIObject, component: OpenUIObject?): Set<String> {
            val explicit = component?.get("bindable") as? OpenUIArray
            if (explicit != null) return explicit.array.mapNotNull { (it as? OpenUIValue.Str)?.value }.filter { props[it] != null }.toHashSet()
            val marked = props.keyArray.indices.filter { ((props.valueArray[it] as? OpenUIObject)?.get("x-openui-binding") as? OpenUIValue.Bool)?.value == true }
            if (marked.isNotEmpty()) return marked.map { props.keyArray[it] }.toHashSet()
            val signature = (component?.get("signature") as? OpenUIValue.Str)?.value ?: return emptySet()
            return bindablePropsFromSignature(signature).filter { props[it] != null }.toHashSet()
        }

        /**
         * The documented fallback for 1.2 libraries, which carry no binding metadata: the names
         * declared `name: $binding<...>` (or `name?: $binding<...>`) in a prompt signature.
         */
        internal fun bindablePropsFromSignature(signature: String): List<String> {
            val out = ArrayList<String>()
            val marker = ": \$binding<"
            var from = 0
            while (true) {
                val at = signature.indexOf(marker, from)
                if (at < 0) return out
                var end = at
                if (end > 0 && signature[end - 1] == '?') end--
                var start = end
                while (start > 0 && JsCoercion.isAsciiWord(signature[start - 1])) start--
                if (start < end) out.add(signature.substring(start, end))
                from = at + 1
            }
        }
    }
}
