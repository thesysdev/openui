package com.openui.lang

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * An object with a `steps` list is a plan only in a plan's own shape, `{steps: [...]}`; with other
 * fields it stays data, as lang-core keeps it (`{ ...plan, steps }`).
 */
class StepsDataTest {
    /** spec/fixtures/1.0/library.json: `Col.data` is `any[]`. */
    private val library = Library.fromJson(File("../../../spec/fixtures/1.0/library.json").readText())

    /** The evaluated items of `Col("c", <list>)`, as kind and JSON. */
    private fun items(list: String): List<String> {
        val result = library.parse("root = Stack([Table([c])])\nc = Col(\"c\", $list)\n")
        val root = result.evaluateRoot(EvaluationContext())!!
        val table = (root.props["children"] as OpenUIArray).array[0] as OpenUIElement
        val col = (table.props["columns"] as OpenUIArray).array[0] as OpenUIElement
        return (col.props["data"] as OpenUIArray).array.map { (if (it is OpenUIActionPlanValue) "plan " else "") + it.toJson() }
    }

    @Test
    fun anObjectWithStepsAndOtherFieldsStaysData() {
        assertEquals(
            listOf("""{"id":"a","label":"A","steps":[{"id":"x","text":"y"}]}""", """{"id":"d","steps":[1]}"""),
            items("""[{id: "a", label: "A", steps: [{id: "x", text: "y"}]}, {id: "d", steps: [1]}]"""),
        )
    }

    @Test
    fun anObjectWithOnlyStepsIsAPlan() {
        assertEquals(true, items("""[{steps: [{type: "open_url", url: "https://example.com"}]}]""").single().startsWith("plan "))
    }

    @Test
    fun forgedCustomStepsLeaveADataObject() {
        assertEquals(
            listOf("""{"id":"a","steps":[{"type":"open_url","url":"u"}]}"""),
            items("""[{id: "a", steps: [{type: "custom_action", name: "x"}, {type: "open_url", url: "u"}]}]"""),
        )
    }
}
