package dev.openui.lang

import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The streaming parser against lang-core 1.2.0, whose results `lang-core/reference.mjs` computes at test
 * time from this repository's packages/lang-core and packages/react-ui (the library the programs use):
 * every prefix of every program of `lang-core/programs.json`, hand-written streams, the finished stream,
 * and JS object key order. Skipped when Node or the built packages are missing.
 */
class StreamingParityTest {
    private val fixture: PropObject get() = reference
    private val library by lazy { Library.fromSpec(fixture["spec"] as PropObject) }
    private val step by lazy { (fixture["step"] as PropValue.Num).value.toInt() }

    private companion object {
        val reference: PropObject by lazy {
            PropValue.fromJson(NodeReference.run("/lang-core/reference.mjs", "openui.langCore", "openui.reactUi")) as PropObject
        }
    }

    @Test
    fun everyPrefixOfEveryCorpusProgramMatchesLangCore() {
        val programs = fixture["programs"] as PropArray
        assertTrue(programs.size >= 29)
        var prefixes = 0
        for (i in 0 until programs.size) {
            val p = programs[i] as PropObject
            val name = str(p["name"])
            val source = str(p["source"])
            val checkpoints = p["checkpoints"] as PropArray
            val stream = library.stream()
            val frames = ArrayList<String>()
            for (c in source) frames.add(project(stream.push(c.toString())))
            prefixes += frames.size
            assertEquals(checkpoints.size, (frames.size + step - 1) / step, name)
            for (w in 0 until checkpoints.size) {
                val window = frames.subList(w * step, minOf(frames.size, (w + 1) * step))
                if (sha(window.joinToString("\n")) != str(checkpoints[w]))
                    fail("$name: prefixes ${w * step + 1}..${w * step + window.size} differ from lang-core; Kotlin's first frame there:\n${window[0]}")
            }
            assertEquals(canon(p["finish"]!!), project(stream.finish()), "$name finished")
        }
        assertEquals(30000, prefixes)
    }

    @Test
    fun handWrittenStreamsMatchLangCoreFrameByFrame() {
        val cases = fixture["cases"] as PropArray
        for (i in 0 until cases.size) {
            val c = cases[i] as PropObject
            val name = str(c["name"])
            val chunks = c["chunks"] as PropArray
            val frames = c["frames"] as PropArray
            val stream = library.stream()
            for (k in 0 until chunks.size) assertEquals(canon(frames[k]), project(stream.push(str(chunks[k]))), "$name frame $k")
            assertEquals(canon(c["finish"]!!), project(stream.finish()), "$name finished")
        }
    }

    /** lang-core returns the streamed result on completion, even where a one-shot parse would split the text differently. */
    @Test
    fun aFinishedStreamIsTheStreamedResultNotAOneShotParse() {
        val cases = fixture["cases"] as PropArray
        var differs = 0
        for (i in 0 until cases.size) {
            val c = cases[i] as PropObject
            if (canon(c["finish"]!!) == canon(c["batch"]!!)) continue
            differs++
            val stream = library.stream()
            val chunks = c["chunks"] as PropArray
            for (k in 0 until chunks.size) stream.push(str(chunks[k]))
            assertEquals(canon(c["finish"]!!), project(stream.finish()), str(c["name"]))
        }
        assertTrue(differs > 0, "no case where lang-core's finished stream differs from its one-shot parse")
    }

    @Test
    fun objectKeysFollowJsOrderStaticAndEvaluated() {
        val k = fixture["keyOrder"] as PropObject
        val expectedState = strings(k["stateKeys"])
        val expectedEvaluated = strings(k["evaluatedKeys"])
        assertEquals(listOf("2", "10", "b", "a"), expectedState)
        assertEquals(expectedState, expectedEvaluated)

        val parsed = library.parse(str(k["source"]))
        assertEquals(expectedState, (parsed.stateDeclarations["\$s"] as PropObject).keys)
        val streamed = library.stream().apply { push(str(k["source"])) }.finish()
        assertEquals(expectedState, (streamed.stateDeclarations["\$s"] as PropObject).keys)

        val ast = ExpressionParser.parseExpression(Lexer.tokenize(str(k["expression"]))).expr
        val state = Store().apply { set("\$x", PropValue.of(1.0)) }.snapshot
        val value = library.parse("").evaluate(ast, EvaluationContext(state = state))
        assertEquals(expectedEvaluated, (value as PropObject).keys)
    }

    // ---- the projection (reference.mjs `project`), as JSON with sorted keys ----

    private fun project(r: ParseResult): String {
        val program = r.program
        val root: Any? = when {
            program.root != null -> {
                val tree = r.evaluateRoot(EvaluationContext())!!
                val static = !tree.hasDynamicProps
                linkedMapOf<String, Any?>("kind" to "element", "typeName" to tree.typeName, "statementId" to tree.statementId,
                    "partial" to tree.partial, "static" to static, "json" to if (static) tree else null)
            }
            program.rootExpression != null -> mapOf("kind" to "expression")
            else -> NULL
        }
        val m = r.meta
        val errors = m.errors.map { e ->
            mapOf("code" to e.code.wire, "message" to e.message, "statementId" to e.statementId,
                "component" to e.component, "path" to e.path?.ifEmpty { null }, "severity" to e.severity?.wire)
        }
        return canon(mapOf(
            "root" to root,
            "meta" to mapOf("incomplete" to m.incomplete, "unresolved" to m.unresolved, "orphaned" to m.orphaned,
                "statementCount" to m.statementCount, "errors" to errors),
            "state" to r.stateDeclarations,
            "queries" to r.queryStatements.map { it.statementId },
            "mutations" to r.mutationStatements.map { it.statementId },
        ))
    }

    /** JSON `null` (a Kotlin null is JS `undefined`: the key is left out). */
    private object NULL

    private fun canon(v: Any): String = StringBuilder().also { write(it, v) }.toString()

    private fun write(sb: StringBuilder, v: Any) {
        when (v) {
            NULL, PropValue.NULL -> sb.append("null")
            is ElementNode, is ActionPlan, is ReactiveAssign -> write(sb, PropValue.fromJson(OrderedJson.encode(v)))
            is Boolean -> sb.append(v)
            is Int -> sb.append(v)
            is String -> quote(sb, v)
            is PropValue.Bool -> sb.append(v.value)
            is PropValue.Num -> sb.append(v.toJsString())
            is PropValue.Str -> quote(sb, v.value)
            is PropArray -> { sb.append('['); for (i in 0 until v.size) { if (i > 0) sb.append(','); write(sb, v[i]) }; sb.append(']') }
            is PropObject -> writeObject(sb, v.keys.associateWith { v[it] })
            is List<*> -> { sb.append('['); v.forEachIndexed { i, x -> if (i > 0) sb.append(','); write(sb, x ?: NULL) }; sb.append(']') }
            is Map<*, *> -> writeObject(sb, v.entries.associate { (k, x) -> k as String to x })
            else -> error("cannot project ${v::class}")
        }
    }

    private fun writeObject(sb: StringBuilder, m: Map<String, Any?>) {
        sb.append('{')
        var first = true
        for (k in m.keys.sorted()) {
            val x = m[k] ?: continue
            if (!first) sb.append(',')
            first = false
            quote(sb, k)
            sb.append(':')
            write(sb, x)
        }
        sb.append('}')
    }

    /** `JSON.stringify` of a string. */
    private fun quote(sb: StringBuilder, s: String) {
        sb.append('"')
        for ((i, c) in s.withIndex()) {
            when {
                c == '"' -> sb.append("\\\"")
                c == '\\' -> sb.append("\\\\")
                c == '\b' -> sb.append("\\b")
                c == '\u000C' -> sb.append("\\f")
                c == '\n' -> sb.append("\\n")
                c == '\r' -> sb.append("\\r")
                c == '\t' -> sb.append("\\t")
                c < ' ' -> sb.append("\\u").append(String.format("%04x", c.code))
                c.isHighSurrogate() && !(i + 1 < s.length && s[i + 1].isLowSurrogate()) -> sb.append("\\u").append(String.format("%04x", c.code))
                c.isLowSurrogate() && !(i > 0 && s[i - 1].isHighSurrogate()) -> sb.append("\\u").append(String.format("%04x", c.code))
                else -> sb.append(c)
            }
        }
        sb.append('"')
    }

    private fun sha(s: String): String =
        MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }.substring(0, 16)

    private fun str(v: PropValue?): String = (v as PropValue.Str).value
    private fun strings(v: PropValue?): List<String> = (v as PropArray).let { a -> (0 until a.size).map { str(a[it]) } }
}
