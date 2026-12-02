package dev.openui.lang

/**
 * JSON with JavaScript semantics (native; JS gives `JSON.parse`/`JSON.stringify` for free). Both
 * directions are iterative. Decoding keeps every key as an own key (`__proto__` included) in JS key
 * order and accepts a payload of height at most [NESTING_LIMIT]. Encoding follows `JSON.stringify`:
 * an absent (undefined) object value drops its key and an absent array item is `null`, non-finite
 * numbers are `null`, and lone surrogates are escaped.
 */
internal object OrderedJson {
    // ─── Decode ───

    class SyntaxError(message: String) : RuntimeException(message) {
        override fun fillInStackTrace(): Throwable = this
    }
    class DepthError : RuntimeException("JSON nesting exceeds the supported depth") {
        override fun fillInStackTrace(): Throwable = this
    }

    fun decodePublic(json: String): PropValue = try {
        decode(json)
    } catch (e: DepthError) {
        throw OpenUIException(OpenUIError.depthLimit(null, null))
    } catch (e: SyntaxError) {
        throw OpenUIException(OpenUIError(OpenUIError.Source.Parser, OpenUIError.Code.ParseFailed, "Invalid JSON: ${e.message}"))
    }

    /** `JSON.parse(text)` into host values; throws [SyntaxError] or [DepthError]. */
    fun decode(text: String): PropValue {
        val p = Decoder(text)
        val v = p.parse()
        return v
    }

    private class Frame(val isArray: Boolean) {
        val items = ArrayList<PropValue>()
        val obj: ObjectBuilder? = if (isArray) null else ObjectBuilder(4)
        var pendingKey: String? = null
    }

    private class Decoder(val s: String) {
        var i = 0

        fun fail(msg: String): Nothing = throw SyntaxError("$msg at position $i")

        fun ws() {
            while (i < s.length) {
                val c = s[i]
                if (c == ' ' || c == '\t' || c == '\n' || c == '\r') i++ else break
            }
        }

        fun parse(): PropValue {
            val stack = ArrayList<Frame>()
            var result: PropValue? = null
            ws()
            while (true) {
                // Parse one value (or open a container).
                var value: PropValue? = null
                if (i >= s.length) fail("Unexpected end of JSON input")
                when (val c = s[i]) {
                    '{' -> {
                        i++
                        if (stack.size >= NESTING_LIMIT) throw DepthError()
                        val f = Frame(false)
                        ws()
                        if (i < s.length && s[i] == '}') { i++; value = f.obj!!.build(true) } else {
                            stack.add(f)
                            f.pendingKey = key()
                            continue
                        }
                    }
                    '[' -> {
                        i++
                        if (stack.size >= NESTING_LIMIT) throw DepthError()
                        val f = Frame(true)
                        ws()
                        if (i < s.length && s[i] == ']') { i++; value = PropArray(emptyArray(), true) } else {
                            stack.add(f)
                            ws()
                            continue
                        }
                    }
                    '"' -> value = PropValue.Str(string())
                    't' -> { literal("true"); value = PropValue.of(true) }
                    'f' -> { literal("false"); value = PropValue.of(false) }
                    'n' -> { literal("null"); value = PropValue.NULL }
                    else -> if (c == '-' || (c in '0'..'9')) value = PropValue.Num(number()) else fail("Unexpected token")
                }
                // Attach the value, closing containers as they end.
                var v: PropValue = value!!
                while (true) {
                    if (stack.isEmpty()) { result = v; break }
                    val top = stack[stack.size - 1]
                    if (top.isArray) top.items.add(v) else top.obj!!.set(top.pendingKey!!, v)
                    ws()
                    if (i >= s.length) fail("Unexpected end of JSON input")
                    val c = s[i]
                    if (c == ',') {
                        i++
                        ws()
                        if (!top.isArray) top.pendingKey = key()
                        break
                    }
                    if ((top.isArray && c == ']') || (!top.isArray && c == '}')) {
                        i++
                        stack.removeAt(stack.size - 1)
                        v = if (top.isArray) PropArray(top.items.toTypedArray(), true) else top.obj!!.build(true)
                        continue
                    }
                    fail("Unexpected token")
                }
                if (result != null) break
                ws()
            }
            ws()
            if (i != s.length) fail("Unexpected non-whitespace character after JSON")
            return result!!
        }

        fun key(): String {
            ws()
            if (i >= s.length || s[i] != '"') fail("Expected property name")
            val k = string()
            ws()
            if (i >= s.length || s[i] != ':') fail("Expected ':'")
            i++
            ws()
            return k
        }

        fun literal(word: String) {
            if (!s.startsWith(word, i)) fail("Unexpected token")
            i += word.length
        }

        fun number(): Double {
            val start = i
            if (s[i] == '-') i++
            if (i >= s.length) fail("No number after minus sign")
            if (s[i] == '0') i++
            else if (s[i] in '1'..'9') { while (i < s.length && s[i] in '0'..'9') i++ }
            else fail("No number after minus sign")
            if (i < s.length && s[i] == '.') {
                i++
                val ds = i
                while (i < s.length && s[i] in '0'..'9') i++
                if (i == ds) fail("Unterminated fractional number")
            }
            if (i < s.length && (s[i] == 'e' || s[i] == 'E')) {
                i++
                if (i < s.length && (s[i] == '+' || s[i] == '-')) i++
                val ds = i
                while (i < s.length && s[i] in '0'..'9') i++
                if (i == ds) fail("Exponent part is missing a number")
            }
            return java.lang.Double.parseDouble(s.substring(start, i))
        }

        fun string(): String {
            i++ // opening quote
            val sb = StringBuilder()
            while (true) {
                if (i >= s.length) fail("Unterminated string in JSON")
                val c = s[i]
                when {
                    c == '"' -> { i++; return sb.toString() }
                    c == '\\' -> {
                        val next = JsCoercion.jsonEscape(s, i + 1, s.length, sb)
                        if (next < 0) fail(if (i + 1 < s.length && s[i + 1] == 'u') "Bad Unicode escape" else "Bad escaped character")
                        i = next
                    }
                    c < ' ' -> fail("Bad control character in string literal")
                    else -> { sb.append(c); i++ }
                }
            }
        }
    }

    // ─── Encode ───

    /** `JSON.stringify(v)`; throws [SizeLimitExceeded]. Undefined at the top gives "null". */
    fun encode(v: PropValue): String {
        val sb = StringBuilder()
        write(v, sb, false)
        return sb.toString()
    }

    fun encodePublic(v: PropValue): String = try {
        encode(v)
    } catch (e: SizeLimitExceeded) {
        throw OpenUIException(OpenUIError.sizeLimit(null))
    }

    /** For `toString()`: never throws; truncated past the size limit. */
    fun encodeLenient(v: PropValue): String = try { encode(v) } catch (e: SizeLimitExceeded) { "<value too large>" }

    /** `JSON.stringify` with JS string escaping (lone surrogates escaped). */
    fun quote(s: String, sb: StringBuilder) {
        if (sb.length.toLong() + s.length + 2 > MAX_STRING_LENGTH) throw SizeLimitExceeded()
        sb.append('"')
        var i = 0
        val n = s.length
        while (i < n) {
            val c = s[i]
            when {
                c == '"' -> sb.append("\\\"")
                c == '\\' -> sb.append("\\\\")
                c == '\n' -> sb.append("\\n")
                c == '\r' -> sb.append("\\r")
                c == '\t' -> sb.append("\\t")
                c == '\b' -> sb.append("\\b")
                c == '\u000C' -> sb.append("\\f")
                c < ' ' -> hex(c, sb)
                Character.isHighSurrogate(c) -> {
                    if (i + 1 < n && Character.isLowSurrogate(s[i + 1])) { sb.append(c).append(s[i + 1]); i++ } else hex(c, sb)
                }
                Character.isLowSurrogate(c) -> hex(c, sb)
                else -> sb.append(c)
            }
            if (sb.length > MAX_STRING_LENGTH) throw SizeLimitExceeded()
            i++
        }
        appendBounded(sb, '"')
    }

    private fun hex(c: Char, sb: StringBuilder) {
        sb.append("\\u")
        val h = Integer.toHexString(c.code)
        for (k in h.length until 4) sb.append('0')
        sb.append(h)
    }

    private fun number(d: Double, sb: StringBuilder) {
        appendBounded(sb, if (d.isNaN() || d.isInfinite()) "null" else JsCoercion.numToStr(d))
    }

    /**
     * One container being written: its children as (key or null, value) in output order.
     * `stable` sorts object keys (JS order of the sorted copy) and writes stableStringify markers.
     */
    private class Open(val keys: List<String>?, val values: List<PropValue>, val close: Char) {
        var next = 0
        var wrote = false
    }

    /** The members of a value as JSON sees them: (keys or null for an array, values), or null for a leaf. */
    private fun members(v: PropValue): Pair<List<String>?, List<PropValue>>? = when (v) {
        is PropArray -> Pair(null, v.items)
        is PropObject -> Pair(v.keys, v.valueArray.asList())
        is ElementNode -> elementMembers(v)
        is ActionPlan -> Pair(listOf("steps"), listOf(PropArray(v.steps.map { stepData(it) }.toTypedArray(), false)))
        is ReactiveAssign -> Pair(listOf("__reactive", "target", "expr"),
            listOf(PropValue.Str("assign"), PropValue.Str(v.target), AstData.toData(v.expr)))
        else -> null
    }

    private fun elementMembers(e: ElementNode): Pair<List<String>, List<PropValue>> {
        val keys = arrayListOf("type", "typeName", "props", "partial", "hasDynamicProps")
        val values = arrayListOf<PropValue>(PropValue.Str("element"), PropValue.Str(e.typeName), e.props,
            PropValue.of(e.partial), PropValue.of(e.hasDynamicProps))
        if (e.componentId != null) { keys.add("componentId"); values.add(PropValue.Str(e.componentId)) }
        if (e.statementId != null) { keys.add("statementId"); values.add(PropValue.Str(e.statementId)) }
        return Pair(keys, values)
    }

    /** An action step as the JS object lang-core makes. */
    fun stepData(s: ActionStep): PropValue = when (s) {
        is ActionStep.Run -> PropObject.of("type" to PropValue.Str("run"), "statementId" to PropValue.Str(s.statementId),
            "refType" to PropValue.Str(if (s.refType == RefType.Query) "query" else "mutation"))
        is ActionStep.ContinueConversation -> {
            val b = ObjectBuilder(3)
            b.set("type", PropValue.Str("continue_conversation"))
            b.set("message", PropValue.Str(s.message))
            b.set("context", s.context ?: PropValue.UNDEFINED)
            b.build(false)
        }
        is ActionStep.OpenUrl -> PropObject.of("type" to PropValue.Str("open_url"), "url" to PropValue.Str(s.url))
        is ActionStep.SetState -> PropObject.of("type" to PropValue.Str("set"), "target" to PropValue.Str(s.target),
            "valueAST" to AstData.toData(s.valueAst))
        is ActionStep.Reset -> PropObject.of("type" to PropValue.Str("reset"),
            "targets" to PropArray(s.targets.map { PropValue.Str(it) as PropValue }.toTypedArray(), false))
        is ActionStep.Custom -> PropObject.of("type" to PropValue.Str("custom_action"), "name" to PropValue.Str(s.name), "params" to s.params)
        is ActionStep.Unknown -> s.raw
    }

    private fun isAbsent(v: PropValue): Boolean = v is PropValue.Null && v.isAbsent

    private fun sortedMembers(keys: List<String>, values: List<PropValue>): Pair<List<String>, List<PropValue>> {
        // Object.keys(val).sort() copied into a fresh object: integer-like keys end up first, ascending.
        val order = (keys.indices).sortedWith(Comparator { a, b -> keys[a].compareTo(keys[b]) })
        val b = ObjectBuilder(keys.size)
        for (i in order) b.set(keys[i], values[i])
        val o = b.build(false)
        return Pair(o.keys, o.valueArray.asList())
    }

    /** The value a stableStringify replacer writes in place of `v` (markers for undefined and non-finite numbers). */
    private fun stableLeaf(v: PropValue): PropValue {
        if (isAbsent(v)) return PropValue.Str("__undefined__")
        if (v is PropValue.Num) {
            if (v.value.isNaN()) return PropValue.Str("__NaN__")
            if (v.value == Double.POSITIVE_INFINITY) return PropValue.Str("__Inf__")
            if (v.value == Double.NEGATIVE_INFINITY) return PropValue.Str("__-Inf__")
        }
        return v
    }

    /** Iterative writer for `JSON.stringify(v)` (or queryManager's stableStringify when `stable`). */
    fun write(root: PropValue, sb: StringBuilder, stable: Boolean) {
        val stack = ArrayList<Open>()
        var pending: PropValue? = if (stable) stableLeaf(root) else root
        while (true) {
            val v = pending
            if (v != null) {
                pending = null
                val m = members(v)
                if (m == null) {
                    when (v) {
                        is PropValue.Null -> appendBounded(sb, "null")
                        is PropValue.Bool -> appendBounded(sb, if (v.value) "true" else "false")
                        is PropValue.Num -> number(v.value, sb)
                        is PropValue.Str -> quote(v.value, sb)
                        else -> appendBounded(sb, "null")
                    }
                } else if (m.first == null) {
                    appendBounded(sb, '[')
                    stack.add(Open(null, m.second, ']'))
                } else {
                    appendBounded(sb, '{')
                    val sorted = if (stable) sortedMembers(m.first!!, m.second) else Pair(m.first!!, m.second)
                    stack.add(Open(sorted.first, sorted.second, '}'))
                }
            }
            if (stack.isEmpty()) return
            val top = stack[stack.size - 1]
            if (top.next >= top.values.size) {
                appendBounded(sb, top.close)
                stack.removeAt(stack.size - 1)
                continue
            }
            val i = top.next++
            var child = top.values[i]
            if (stable) child = stableLeaf(child)
            if (top.keys == null) {
                if (top.wrote) appendBounded(sb, ',')
                top.wrote = true
                pending = if (isAbsent(child)) PropValue.NULL else child
            } else {
                if (isAbsent(child)) continue
                if (top.wrote) appendBounded(sb, ',')
                top.wrote = true
                quote(top.keys[i], sb)
                appendBounded(sb, ':')
                pending = child
            }
        }
    }
}
