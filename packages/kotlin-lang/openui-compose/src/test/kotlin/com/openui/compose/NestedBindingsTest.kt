package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue

/**
 * `$variables` nested inside array and object props (`Grid(..., $rows)`,
 * `List([{v: $rows[0]}])`) are evaluated again after a state write, as React re-renders them.
 */
class NestedBindingsTest {
    private val grid = testComponent(
        "Grid",
        props = listOf(OpenUIProp.string("name"), OpenUIProp.any("data")),
    ) {}
    private val pairs = testComponent(
        "Pairs",
        props = listOf(OpenUIProp.array("rows", OpenUIPropType.ObjectOf(listOf(OpenUIProp.string("left"), OpenUIProp.string("right"))))),
    ) {}
    private val lib = OpenUILibrary(basicComponents + grid + pairs, "Stack")

    private fun session(program: String): OpenUISession =
        OpenUISession(lib, coroutineContext = Dispatchers.Unconfined).also { it.append(program); it.finish() }

    private fun child(s: OpenUISession, i: Int): OpenUINodeInfo = (s.rootInfo!!.slots.first().second[i] as OpenUISlotItem.Child).info

    private fun prop(info: OpenUINodeInfo, name: String): String = info.props.first { it.first == name }.second.toJson()

    private val program = """
        ${'$'}rows = [{id: "a", values: ["x", 1]}]
        root = Stack([g, p, t, o])
        g = Grid("t", ${'$'}rows)
        p = Pairs([{left: "first", right: ${'$'}rows[0].values[0]}])
        t = TextContent("v " + ${'$'}rows[0].values[0])
        o = Grid("o", {inner: [${'$'}rows[0].id]})
    """.trimIndent()

    @Test
    fun aDirectArrayBindingIsReEvaluated() {
        val s = session(program)
        assertEquals("""[{"id":"a","values":["x",1]}]""", prop(child(s, 0), "data"))
        s.writeState("\$rows", OpenUIValue.fromJson("""[{"id":"b","values":["y",2]}]"""))
        assertEquals("""[{"id":"b","values":["y",2]}]""", prop(child(s, 0), "data"))
        assertEquals("\"v y\"", prop(child(s, 2), "text"))
    }

    @Test
    fun aBindingInsideAnArrayOfObjectsIsReEvaluated() {
        val s = session(program)
        assertEquals("""[{"left":"first","right":"x"}]""", prop(child(s, 1), "rows"))
        s.writeState("\$rows", OpenUIValue.fromJson("""[{"id":"b","values":["y",2]}]"""))
        assertEquals("""[{"left":"first","right":"y"}]""", prop(child(s, 1), "rows"))
    }

    @Test
    fun aBindingInsideAnObjectIsReEvaluated() {
        val s = session(program)
        assertEquals("""{"inner":["a"]}""", prop(child(s, 3), "data"))
        s.writeState("\$rows", OpenUIValue.fromJson("""[{"id":"b","values":["y",2]}]"""))
        assertEquals("""{"inner":["b"]}""", prop(child(s, 3), "data"))
    }
}
