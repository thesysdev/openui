package com.openui.ksp

import com.openui.ksp.SourceDefaults.Constant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The default reader (Kotlin's lexer): locating a parameter's default and classifying it. */
class SourceDefaultsTest {
    private val src = """
        @OpenUIComponent
        @Composable
        fun Rating(value: Double, max: Double = 5.0, label: String? = "a, (b)", tone: Tone = Tone.Neutral,
                   onPress: (() -> Unit)? = null, items: Map<String, Int> = mapOf("a" to 1, "b" to 2),
                   // a comment = 3, with commas
                   step: Int = /* inline */ -2, content: @Composable () -> Unit = {}, `when`: String = ${"\"\"\""}x, ${'$'}y${"\"\"\""}) {}
    """.trimIndent()

    private fun default(line: Int, name: String) = SourceDefaults.defaultTokens(src, line, name)?.let(SourceDefaults::text)

    @Test
    fun locatesExactlyTheParametersDefault() {
        assertEquals("", default(3, "value"))
        assertEquals("5.0", default(3, "max"))
        assertEquals("\"a, (b)\"", default(3, "label"))
        assertEquals("Tone.Neutral", default(3, "tone"))
        assertEquals("null", default(4, "onPress"))
        assertEquals("mapOf(\"a\"to 1,\"b\"to 2)", default(4, "items"))
        assertEquals("-2", default(6, "step"), "comments are skipped")
        assertEquals("{}", default(6, "content"))
        assertNull(SourceDefaults.defaultTokens(src, 3, "missing"))
    }

    @Test
    fun aNameInsideAFunctionTypeIsNotTheParameter() {
        // One line: `label:` inside the labelled function type comes first, the parameter `label` after it.
        val one = "@OpenUIComponent @Composable fun Btn(onPick: ((label: String) -> Unit)? = null, label: String = \"OK\") {}"
        assertEquals("\"OK\"", SourceDefaults.defaultTokens(one, 1, "label")?.let(SourceDefaults::text))
        assertEquals("null", SourceDefaults.defaultTokens(one, 1, "onPick")?.let(SourceDefaults::text))
        // A line inside the list, and one that starts inside an earlier parameter's parentheses.
        val multi = "fun Btn(\n    onPick: ((label: String) -> Unit)? = null, label: String = \"OK\",\n    x: Int = f(\n        1), y: Int = 2,\n) {}"
        assertEquals("\"OK\"", SourceDefaults.defaultTokens(multi, 2, "label")?.let(SourceDefaults::text))
        assertEquals("2", SourceDefaults.defaultTokens(multi, 4, "y")?.let(SourceDefaults::text))
    }

    private fun constant(expr: String): Constant? {
        val toks = SourceDefaults.defaultTokens("fun f(x: T = $expr) {}", 1, "x")!!
        return SourceDefaults.constant(toks)
    }

    @Test
    fun acceptsNumbers() {
        for ((expr, json) in listOf("5" to "5", "5.0" to "5", "-2.5" to "-2.5", "1_000" to "1000", "3L" to "3", "2.5f" to "2.5",
            "0x1F" to "31", "0b101" to "5", "1e3" to "1000", "-0.5" to "-0.5", ".5" to "0.5")) {
            val c = assertIs<Constant.Number>(constant(expr), expr)
            assertEquals(json, c.json, expr)
            assertEquals(expr, c.kotlin, expr)
        }
    }

    @Test
    fun acceptsStringsBooleansNullAndNames() {
        assertEquals("plain", assertIs<Constant.Text>(constant("\"plain\"")).value)
        assertEquals("q\"\tA\$\\", assertIs<Constant.Text>(constant("\"q\\\"\\t\\u0041\\\$\\\\\"")).value)
        assertEquals("raw \\n \"q\"", assertIs<Constant.Text>(constant("\"\"\"raw \\n \"q\"\"\"\"")).value, "raw strings keep backslashes")
        assertEquals("", assertIs<Constant.Text>(constant("\"\"")).value)
        assertEquals(true, assertIs<Constant.Bool>(constant("true")).value)
        assertEquals(false, assertIs<Constant.Bool>(constant("false")).value)
        assertEquals(Constant.Null, constant("null"))
        assertEquals(listOf("Tone", "Loud"), assertIs<Constant.Name>(constant("Tone.Loud")).segments)
        assertEquals(listOf("Loud"), assertIs<Constant.Name>(constant("Loud")).segments)
    }

    @Test
    fun acceptsListsOfConstants() {
        assertEquals(0, assertIs<Constant.Items>(constant("emptyList()")).values.size)
        assertEquals(0, assertIs<Constant.Items>(constant("listOf()")).values.size)
        val items = assertIs<Constant.Items>(constant("listOf(\"a, b\", -2.5, true, Tone.Loud)")).values
        assertEquals("a, b", assertIs<Constant.Text>(items[0]).value)
        assertEquals("-2.5", assertIs<Constant.Number>(items[1]).json)
        assertEquals(true, assertIs<Constant.Bool>(items[2]).value)
        assertEquals(listOf("Tone", "Loud"), assertIs<Constant.Name>(items[3]).segments)
    }

    @Test
    fun rejectsEverythingElse() {
        for (expr in listOf("computeMax()", "MAX", "\"v\$x\"", "\"v\${x + 1}\"", "\"\"\"a \$b\"\"\"", "1 + 2", "\"a\" + \"b\"", "-x", "2u",
            "listOf(computeMax())", "listOf(listOf(1))", "listOf(1,)", "emptyList<String>()", "mutableListOf(1)", "arrayOf(1)", "Tone.valueOf(\"A\")", "if (a) 1 else 2", "5.0.toFloat()", "(5)", "!true", "'c'")) {
            val c = constant(expr)
            assertTrue(c == null || c is Constant.Name, "$expr must not be a constant, got $c")
            if (c is Constant.Name) assertNull(SourceDefaults.enumEntry(c, "Tone", "t.Tone", listOf("Quiet", "Loud")), expr)
        }
    }

    @Test
    fun enumEntriesQualifiedOrImported() {
        val entries = listOf("Quiet", "Loud")
        fun entry(expr: String) = SourceDefaults.enumEntry(constant(expr) as Constant.Name, "Tone", "t.Tone", entries)
        assertEquals("Loud", entry("Tone.Loud"))
        assertEquals("Loud", entry("Loud"))
        assertEquals("Loud", entry("t.Tone.Loud"))
        // A nested enum written through its outer class (any trailing part of the qualified name).
        fun nested(expr: String) = SourceDefaults.enumEntry(constant(expr) as Constant.Name, "Tone", "t.Outer.Tone", entries)
        assertEquals("Loud", nested("Outer.Tone.Loud"))
        assertEquals("Loud", nested("t.Outer.Tone.Loud"))
        assertNull(nested("Other.Tone.Loud"))
        assertNull(nested("uter.Tone.Loud"))
        assertNull(entry("Other.Loud"))
        assertNull(entry("Tone.Missing"))
        assertNull(entry("MAX"))
    }

    @Test
    fun acceptsEmptyMaps() {
        assertEquals(Constant.EmptyMap, constant("emptyMap()"))
        assertEquals(Constant.EmptyMap, constant("mapOf()"))
        assertNull(constant("mapOf(\"a\" to 1)"), "a map with entries is not a constant")
        assertNull(constant("emptyMap<String, Int>()"), "type arguments are not read")
    }

    @Test
    fun readsAnIntEnumEntrysValue() {
        val src = "enum class Level(val value: Int) {\n    Low(1), Mid(0x10),\n    High(-3), Bad(f()),\n}"
        assertEquals(1, SourceDefaults.enumEntryInt(src, 2, "Low"))
        assertEquals(16, SourceDefaults.enumEntryInt(src, 2, "Mid"))
        assertEquals(-3, SourceDefaults.enumEntryInt(src, 3, "High"))
        assertNull(SourceDefaults.enumEntryInt(src, 3, "Bad"))
    }
}
