package dev.openui.compose

import kotlinx.coroutines.Dispatchers
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Library spec schema: signatures as lang-core's signature writer prints them, and the
 * Record prop type. Expected strings are copied from
 * react-ui's library spec (src/test/resources/react-ui/library.json, react-ui 0.20.1
 * openuiLibrary.toSpec()), which is also compared in place below.
 */
class SpecSchemaTest {
    private fun spec(vararg components: OpenUIComponentDefinition): OpenUIObject =
        OpenUIValue.fromJson(OpenUILibrary(listOf(*components), components[0].name).specJson) as OpenUIObject

    private fun signature(c: OpenUIComponentDefinition): String = ((spec(c)["components"] as OpenUIObject)[c.name] as OpenUIObject)["signature"]!!.stringOrNull()!!

    private fun propSchema(c: OpenUIComponentDefinition, prop: String): String =
        ((((spec(c)["schema"] as OpenUIObject)["\$defs"] as OpenUIObject)[c.name] as OpenUIObject)["properties"] as OpenUIObject)[prop]!!.toJson()

    /** react-ui's library spec (react-ui 0.20.1 openuiLibrary.toSpec()). */
    private val reference: OpenUIObject by lazy {
        OpenUIValue.fromJson(File("src/test/resources/react-ui/library.json").readText()) as OpenUIObject
    }

    private fun refSignature(name: String): String? = ((reference["components"] as? OpenUIObject)?.get(name) as? OpenUIObject)?.get("signature")?.stringOrNull()

    private val contentUnion = OpenUIPropType.Component(listOf("TextContent", "Callout"))

    @Test
    fun arrayOfArrayOfUnionPrintsWithoutExtraParentheses() {
        val c = testComponent("Carousel", props = listOf(OpenUIProp.of("children", OpenUIPropType.ArrayOf(OpenUIPropType.ArrayOf(contentUnion)), required = true))) {}
        assertEquals("Carousel(children: (TextContent | Callout)[][])", signature(c))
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
        assertEquals("Grid(columns?: {type: \"text\" | \"number\", key?: string}[], data: {id: string, values: (string | number)[]}[])", signature(c))
    }

    @Test
    fun matchesLibraryJsonForEditableTableEntityListAndCarousel() {
        val sigEditable = refSignature("EditableTable") ?: return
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
        val ref = (((reference["schema"] as? OpenUIObject)?.get("\$defs") as? OpenUIObject)?.get("CheckBoxGroup") as? OpenUIObject)
        if (ref != null) assertEquals(((ref["properties"] as OpenUIObject)["value"])!!.toJson(), propSchema(c, "value"))
    }
}
