package com.openui.compose

import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray

/**
 * Library spec schema: signatures as lang-core's signature writer prints them, and the
 * Record prop type. Expected strings are copied from react-ui's library spec
 * (openuiLibrary.toSpec()), which the tests marked so also compare in place: react-ui/library.mjs
 * computes it at test time from this repository's packages/react-ui (skipped when Node or the built
 * package is missing).
 */
class SpecSchemaTest {
    private fun spec(vararg components: OpenUIComponentDefinition): OpenUIObject =
        OpenUIValue.fromJson(OpenUILibrary(listOf(*components), components[0].name).specJson) as OpenUIObject

    private fun signature(c: OpenUIComponentDefinition): String = ((spec(c)["components"] as OpenUIObject)[c.name] as OpenUIObject)["signature"]!!.stringOrNull()!!

    private fun propSchema(c: OpenUIComponentDefinition, prop: String): String =
        ((((spec(c)["schema"] as OpenUIObject)["\$defs"] as OpenUIObject)[c.name] as OpenUIObject)["properties"] as OpenUIObject)[prop]!!.toJson()

    /** react-ui's library spec (openuiLibrary.toSpec()), from react-ui/library.mjs. */
    private val reference: OpenUIObject get() = reactUi

    private companion object {
        val reactUi: OpenUIObject by lazy { OpenUIValue.fromJson(NodeReference.run("/react-ui/library.mjs", "openui.reactUi")) as OpenUIObject }
    }

    private fun refSignature(name: String): String = (((reference["components"] as OpenUIObject)[name] as OpenUIObject)["signature"])!!.stringOrNull()!!

    private val contentUnion = OpenUIPropType.Component(listOf("TextContent", "Callout"))

    /**
     * `$defs` in the order zod's toJSONSchema meets each definition (react-lang toSpec): components in
     * library order, each one's props depth-first, so ActionExpression follows the first component with
     * an action prop and a child component is listed where a prop first refers to it.
     */
    @Test
    fun defsAreInTheOrderZodMeetsThem() {
        fun defsOf(vararg cs: OpenUIComponentDefinition): List<String> =
            ((OpenUIValue.fromJson(OpenUILibrary(listOf(*cs), cs.last().name).specJson) as OpenUIObject)["schema"] as OpenUIObject)
                .let { (it["\$defs"] as OpenUIObject).keys.toList() }
        val text = testComponent("Text", props = listOf(OpenUIProp.string("text", required = true))) {}
        val button = testComponent("Button", props = listOf(OpenUIProp.string("label", required = true), OpenUIProp.of("action", OpenUIPropType.Action))) {}
        val stack = testComponent("Stack", props = listOf(OpenUIProp.of("children", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf("Text", "Button"))), required = true))) {}
        assertEquals(listOf("Text", "Button", "ActionExpression", "Stack"), defsOf(text, button, stack))
        // A container listed first: its children follow it, where its prop refers to them.
        assertEquals(listOf("Stack", "Text", "Button", "ActionExpression"), defsOf(stack, text, button))
    }

    @Test
    fun arrayOfArrayOfUnionPrintsWithoutExtraParentheses() {
        val c = testComponent("Carousel", props = listOf(OpenUIProp.of("children", OpenUIPropType.ArrayOf(OpenUIPropType.ArrayOf(contentUnion)), required = true))) {}
        assertEquals("Carousel(children: (TextContent | Callout)[][])", signature(c))
    }

    /** lang-core's edge cases: JSON literals, quoted prop names, a named union array, named types inline in calls. */
    @Test
    fun signatureEdgeCases() {
        val node = OpenUIPropType.Named("Node", OpenUIPropType.Union(listOf(OpenUIPropType.Text, contentUnion)))
        val c = testComponent("C", props = listOf(
            OpenUIProp.choice("q", listOf("say \"hi\"", "a\\b"), required = true),
            OpenUIProp.string("aria-label"),
            OpenUIProp.of("children", OpenUIPropType.ArrayOf(node), required = true),
        )) {}
        assertEquals("C(q: \"say \\\"hi\\\"\" | \"a\\\\b\", \"aria-label\"?: string, children: Node[])", signature(c))
        assertEquals("(string | TextContent | Callout)[]", signatureType(OpenUIPropType.ArrayOf(node), inline = true))
        assertEquals("null", signatureType(OpenUIPropType.Nullable(OpenUIPropType.Literal(OpenUIValue.NULL))))
    }

    @Test
    fun scalarUnionArrayKeepsItsParenthesesAndObjectArraysHaveNone() {
        val row = OpenUIPropType.ObjectOf(listOf(
            OpenUIProp.string("id", required = true),
            OpenUIProp.of("values", OpenUIPropType.ArrayOf(OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.Number))), required = true),
        ))
        val col = OpenUIPropType.ObjectOf(listOf(
            OpenUIProp.choice("type", listOf("text", "number"), required = true),
            OpenUIProp.string("key", required = true, default = "default"),
        ))
        val c = testComponent("Grid", props = listOf(
            OpenUIProp.of("columns", OpenUIPropType.ArrayOf(col), default = OpenUIArray(emptyList())),
            OpenUIProp.of("data", OpenUIPropType.ArrayOf(row), required = true),
        )) {}
        assertEquals("Grid(columns?: {type: \"text\" | \"number\", key?: string = \"default\"}[] = [], data: {id: string, values: (string | number)[]}[])", signature(c))
    }

    @Test
    fun matchesReactUiForEditableTable() {
        val sigEditable = refSignature("EditableTable")
        val option = OpenUIPropType.ObjectOf(listOf(OpenUIProp.string("value", required = true), OpenUIProp.string("label", required = true)))
        val column = OpenUIPropType.ObjectOf(listOf(
            OpenUIProp.choice("type", listOf("text", "number", "date-single", "select", "url"), required = true),
            OpenUIProp.string("key", required = true, default = "default"),
            OpenUIProp.string("header", required = true, default = ""),
            OpenUIProp.number("width"),
            OpenUIProp.array("options", option),
        ))
        val row = OpenUIPropType.ObjectOf(listOf(
            OpenUIProp.string("id", required = true),
            OpenUIProp.array("values", OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.Number)), required = true),
        ))
        val editable = testComponent("EditableTable", props = listOf(
            OpenUIProp.string("name", required = true, default = ""),
            OpenUIProp.of("columns", OpenUIPropType.ArrayOf(column), required = true, default = OpenUIArray(emptyList())),
            OpenUIProp.of("data", OpenUIPropType.ArrayOf(row), required = true, default = OpenUIArray(emptyList())),
        )) {}
        assertEquals(sigEditable, signature(editable))
    }

    @Test
    fun recordSchemaAndSignature() {
        val c = testComponent("Group", props = listOf(
            OpenUIProp.string("name", required = true),
            OpenUIProp.record("value", OpenUIPropType.Bool, bindable = true),
        )) {}
        assertEquals("Group(name: string, value?: \$binding<Record<string, boolean>>)", signature(c))
        assertEquals("""{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{"type":"boolean"}}""", propSchema(c, "value"))
    }

    @Test
    fun recordSchemaMatchesReactUiCheckBoxGroup() {
        val c = testComponent("Group", props = listOf(
            OpenUIProp.string("name", required = true),
            OpenUIProp.record("value", OpenUIPropType.Bool, bindable = true),
        )) {}
        val ref = ((reference["schema"] as OpenUIObject)["\$defs"] as OpenUIObject)["CheckBoxGroup"] as OpenUIObject
        assertEquals(((ref["properties"] as OpenUIObject)["value"])!!.toJson(), propSchema(c, "value"))
    }
}
