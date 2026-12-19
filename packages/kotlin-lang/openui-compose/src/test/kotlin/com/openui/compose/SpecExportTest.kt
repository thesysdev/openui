package com.openui.compose

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** The library `openuiExportSpec` exports (class `SpecExportTestKt`). */
internal val ExportedLibrary: OpenUILibrary by lazy { basicLibrary() }

internal val ExportedPromptOptions = OpenUIPromptOptions(
    preamble = "You help with orders.",
    additionalRules = listOf("Never make up orders."),
    examples = listOf("root = Stack([TextContent(\"Hi\")])"),
    bindings = true,
)

internal val NotPromptOptions = "rules"

/** Prompt options in an object, apart from the library: openui-ksp passes any `<class>.<property>`. */
internal object OtherPromptOptions {
    val Orders: OpenUIPromptOptions = ExportedPromptOptions.with { additionalRules += "Show totals in euros." }
}

/** `openuiExportSpec` (OpenUISpecExport): the spec alone, or `{...spec, promptOptions}` as `openui generate --spec` writes it. */
class SpecExportTest {
    private val library = "com.openui.compose.SpecExportTestKt.ExportedLibrary"

    private fun export(vararg extra: String): String {
        val out = File.createTempFile("openui-spec", ".json").apply { deleteOnExit() }
        OpenUISpecExport.main(arrayOf(library, out.path, *extra))
        return out.readText()
    }

    @Test
    fun withoutPromptOptionsTheFileIsTheSpec() {
        assertEquals(ExportedLibrary.specJson + "\n", export())
    }

    @Test
    fun promptOptionsFollowTheSpecWithoutTheUnsetOnes() {
        assertEquals(
            ExportedLibrary.specJson.dropLast(1) +
                ""","promptOptions":{"bindings":true,"preamble":"You help with orders.",""" +
                """"examples":["root = Stack([TextContent(\"Hi\")])"],"additionalRules":["Never make up orders."]}}""" + "\n",
            export("com.openui.compose.SpecExportTestKt.ExportedPromptOptions"),
        )
        assertEquals("{}", OpenUIPromptOptions().toValue().toJson())
    }

    @Test
    fun promptOptionsNeedNotBeNextToTheLibrary() {
        assertTrue(export("com.openui.compose.OtherPromptOptions.Orders")
            .endsWith(""""additionalRules":["Never make up orders.","Show totals in euros."]}}""" + "\n"))
    }

    @Test
    fun aMissingOrWrongPromptOptionsNamesTheProblem() {
        val missing = assertFailsWith<IllegalArgumentException> { export("com.openui.compose.SpecExportTestKt.AppPromptOptions") }
        assertTrue(missing.message!!.contains("has no property AppPromptOptions"), missing.message)
        val wrong = assertFailsWith<IllegalArgumentException> { export("com.openui.compose.SpecExportTestKt.NotPromptOptions") }
        assertTrue(wrong.message!!.contains("is not an OpenUIPromptOptions (java.lang.String)"), wrong.message)
    }

    @Test
    fun withChangesACopyAndLeavesTheOriginal() {
        val changed = ExportedPromptOptions.with {
            additionalRules += "Show totals in euros."
            examples.clear()
            preamble = null
            editMode = true
        }
        assertEquals(listOf("Never make up orders.", "Show totals in euros."), changed.additionalRules)
        assertEquals(emptyList(), changed.examples)
        assertEquals(null, changed.preamble)
        assertEquals(true, changed.editMode)
        assertEquals(true, changed.bindings)
        // The original is unchanged, and an empty change gives equal options.
        assertEquals(listOf("Never make up orders."), ExportedPromptOptions.additionalRules)
        assertEquals("You help with orders.", ExportedPromptOptions.preamble)
        assertEquals(ExportedPromptOptions, ExportedPromptOptions.with { })
        assertEquals(ExportedPromptOptions.hashCode(), ExportedPromptOptions.with { }.hashCode())
        assertTrue(ExportedPromptOptions != changed)
        assertEquals(
            "OpenUIPromptOptions(preamble=null, additionalRules=[], examples=[], toolExamples=[], bindings=true, " +
                "toolCalls=null, builtinFunctions=null, editMode=null, inlineMode=null)",
            OpenUIPromptOptions(bindings = true).toString(),
        )
    }
}
