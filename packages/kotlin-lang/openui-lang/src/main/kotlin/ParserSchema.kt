package dev.openui.lang

/** lang-core types.ts: ParamMap: catalog components in `$defs` order, plus the call registry. */
internal class ParamMap(
    @JvmField val components: LinkedHashMap<String, List<ParamDef>>,
    @JvmField val callDefs: Map<String, CallDef>,
)

/** lang-core parser/parser.ts: compileSchema, compileParams, inlineDataRefs. */
internal object ParserSchema {
    private fun own(v: PropValue?, key: String): PropValue? = (v as? PropObject)?.get(key)

    /** lang-core validation.ts: getSchemaDefaultValue. Null when the fragment has no `default`. */
    fun schemaDefault(property: PropValue?): PropValue? = own(property, "default")

    /** `/^__schema\d+$/`. */
    private fun isZodHoisted(name: String): Boolean {
        if (!name.startsWith("__schema") || name.length == 8) return false
        for (i in 8 until name.length) if (name[i] !in '0'..'9') return false
        return true
    }

    /**
     * lang-core parser.ts: inlineDataRefs, on the nesting budget. `{$ref: "#/$defs/Format", default: "x"}`
     * becomes the def's body plus the keys beside the `$ref`; a named type that refers to itself stays
     * a `$ref` inside its own body. Results that met no cycle are memoized per (ref, depth).
     */
    private class Inliner(val defs: Map<String, PropValue>) {
        val memo = HashMap<String, PropValue>()
        val inlining = HashSet<String>()
        var cycles = 0

        fun inline(node: PropValue, depth: Int): PropValue {
            if (depth >= NESTING_LIMIT) return node
            return when (node) {
                is PropObject -> inlineObject(node, depth)
                is PropArray -> inlineArray(node, depth)
                is PropValue.Null, is PropValue.Bool, is PropValue.Num, is PropValue.Str, is ElementNode, is ActionPlan, is ReactiveAssign -> node
            }
        }

        private fun inlineObject(node: PropObject, depth: Int): PropValue {
            val ref = node["\$ref"]
            if (ref is PropValue.Str) {
                val body = defs[ref.value]
                if (body == null) return node
                if (inlining.contains(ref.value)) { cycles++; return node }
                val key = "${ref.value}@$depth"
                var inlined = memo[key]
                if (inlined == null) {
                    val before = cycles
                    inlining.add(ref.value)
                    inlined = inline(body, depth + 1)
                    inlining.remove(ref.value)
                    if (cycles == before) memo[key] = inlined
                }
                // { ...body, ...beside }
                val b = ObjectBuilder(8)
                if (inlined is PropObject) for (i in inlined.keyArray.indices) b.set(inlined.keyArray[i], inlined.valueArray[i])
                else if (inlined is PropArray) for (i in inlined.array.indices) b.set(i.toString(), inlined.array[i])
                else if (inlined is PropValue.Str) for (i in inlined.value.indices) b.set(i.toString(), PropValue.Str(inlined.value[i].toString()))
                for (i in node.keyArray.indices) if (node.keyArray[i] != "\$ref") b.set(node.keyArray[i], node.valueArray[i])
                return b.build(node.isHost)
            }
            var changed = false
            val values = Array(node.valueArray.size) {
                val v = node.valueArray[it]
                val next = inline(v, depth + 1)
                if (next !== v) changed = true
                next
            }
            return if (changed) PropObject(node.keyArray, values, node.isHost) else node
        }

        private fun inlineArray(node: PropArray, depth: Int): PropValue {
            var changed = false
            val items = Array(node.array.size) {
                val v = node.array[it]
                val next = inline(v, depth + 1)
                if (next !== v) changed = true
                next
            }
            return if (changed) PropArray(items, node.isHost) else node
        }
    }

    /** lang-core parser.ts: compileParams. */
    private fun compileParams(def: PropValue?, inliner: Inliner?): List<ParamDef> {
        val properties = own(def, "properties") as? PropObject ?: return emptyList()
        val required = HashSet<String>()
        val r = own(def, "required")
        if (r is PropArray) for (x in r.array) if (x is PropValue.Str) required.add(x.value)
        return properties.keyArray.indices.map { i ->
            val key = properties.keyArray[i]
            val prop = properties.valueArray[i]
            val schema = inliner?.inline(prop, 0) ?: prop
            ParamDef(key, required.contains(key), schemaDefault(schema), schema)
        }
    }

    /** lang-core parser.ts: compileSchema. */
    fun compileSchema(schema: PropValue?): ParamMap {
        val components = LinkedHashMap<String, List<ParamDef>>()
        val props = own(schema, "properties") as? PropObject
        val componentNames: Set<String>? = props?.keyArray?.toHashSet()
        val defsObj = own(schema, "\$defs") as? PropObject
        val actions = own(schema, "actions") as? PropObject
        val functions = own(schema, "functions") as? PropObject
        val defs = LinkedHashMap<String, PropValue>()
        val actionNames = HashSet<String>(Builtins.ACTION_DEF_NAMES)
        if (actions != null) actionNames.addAll(actions.keyArray)
        if (defsObj != null) for (i in defsObj.keyArray.indices) {
            val name = defsObj.keyArray[i]
            if (isZodHoisted(name)) continue
            val isData = if (componentNames != null) !componentNames.contains(name) else actionNames.contains(name)
            if (isData) defs["#/\$defs/$name"] = defsObj.valueArray[i]
        }
        val inliner = if (defs.isEmpty()) null else Inliner(defs)
        if (defsObj != null) for (i in defsObj.keyArray.indices) {
            val name = defsObj.keyArray[i]
            if (if (componentNames != null) !componentNames.contains(name) else defs.containsKey("#/\$defs/$name")) continue
            components[name] = compileParams(defsObj.valueArray[i], inliner)
        }
        val callDefs = LinkedHashMap<String, CallDef>(Builtins.CALLS)
        if (functions != null) for (i in functions.keyArray.indices) {
            callDefs[functions.keyArray[i]] = CallDef(CallDef.Kind.Function, compileParams(own(functions.valueArray[i], "params"), inliner), false, false)
        }
        if (actions != null) for (i in actions.keyArray.indices) {
            callDefs[actions.keyArray[i]] = CallDef(CallDef.Kind.Action, compileParams(own(actions.valueArray[i], "params"), inliner), false, false)
        }
        return ParamMap(components, callDefs)
    }
}
