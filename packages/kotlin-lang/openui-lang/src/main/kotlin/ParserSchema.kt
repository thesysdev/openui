package com.openui.lang

/** lang-core types.ts: ParamMap: catalog components in `$defs` order, plus the call registry. */
internal class ParamMap(
    @JvmField val components: LinkedHashMap<String, List<ParamDef>>,
    @JvmField val callDefs: Map<String, CallDef>,
)

/** lang-core parser/parser.ts: compileSchema, compileParams, inlineDataRefs. */
internal object ParserSchema {
    private fun own(v: OpenUIValue?, key: String): OpenUIValue? = (v as? OpenUIObject)?.get(key)

    /** lang-core validation.ts: getSchemaDefaultValue. Null when the fragment has no `default`. */
    fun schemaDefault(property: OpenUIValue?): OpenUIValue? = own(property, "default")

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
    private class Inliner(val defs: Map<String, OpenUIValue>) {
        val memo = HashMap<String, OpenUIValue>()
        val inlining = HashSet<String>()
        var cycles = 0

        fun inline(node: OpenUIValue, depth: Int): OpenUIValue {
            if (depth >= NESTING_LIMIT) return node
            return when (node) {
                is OpenUIObject -> inlineObject(node, depth)
                is OpenUIArray -> inlineArray(node, depth)
                is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> node
            }
        }

        private fun inlineObject(node: OpenUIObject, depth: Int): OpenUIValue {
            val ref = node["\$ref"]
            if (ref is OpenUIValue.Str) {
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
                if (inlined is OpenUIObject) for (i in inlined.keyArray.indices) b.set(inlined.keyArray[i], inlined.valueArray[i])
                else if (inlined is OpenUIArray) for (i in inlined.array.indices) b.set(i.toString(), inlined.array[i])
                else if (inlined is OpenUIValue.Str) for (i in inlined.value.indices) b.set(i.toString(), OpenUIValue.Str(inlined.value[i].toString()))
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
            return if (changed) OpenUIObject(node.keyArray, values, node.isHost) else node
        }

        private fun inlineArray(node: OpenUIArray, depth: Int): OpenUIValue {
            var changed = false
            val items = Array(node.array.size) {
                val v = node.array[it]
                val next = inline(v, depth + 1)
                if (next !== v) changed = true
                next
            }
            return if (changed) OpenUIArray(items, node.isHost) else node
        }
    }

    /** lang-core parser.ts: compileParams. */
    private fun compileParams(def: OpenUIValue?, inliner: Inliner?): List<ParamDef> {
        val properties = own(def, "properties") as? OpenUIObject ?: return emptyList()
        val required = HashSet<String>()
        val r = own(def, "required")
        if (r is OpenUIArray) for (x in r.array) if (x is OpenUIValue.Str) required.add(x.value)
        return properties.keyArray.indices.map { i ->
            val key = properties.keyArray[i]
            val prop = properties.valueArray[i]
            val schema = inliner?.inline(prop, 0) ?: prop
            ParamDef(key, required.contains(key), schemaDefault(schema), schema)
        }
    }

    /** lang-core parser.ts: compileSchema. */
    fun compileSchema(schema: OpenUIValue?): ParamMap {
        val components = LinkedHashMap<String, List<ParamDef>>()
        val props = own(schema, "properties") as? OpenUIObject
        val componentNames: Set<String>? = props?.keyArray?.toHashSet()
        val defsObj = own(schema, "\$defs") as? OpenUIObject
        val actions = own(schema, "actions") as? OpenUIObject
        val functions = own(schema, "functions") as? OpenUIObject
        val defs = LinkedHashMap<String, OpenUIValue>()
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
