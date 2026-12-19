package com.openui.compose

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** The library and its prompt options, next to each other as `openuiExportSpec` finds them (class `SpecExportTestKt`). */
internal val ExportedLibrary: OpenUILibrary by lazy { basicLibrary() }

internal val ExportedPromptOptions = OpenUIPromptOptions(
    preamble = "You help with orders.",
    additionalRules = listOf("Never make up orders."),
    examples = listOf("root = Stack([TextContent(\"Hi\")])"),
    bindings = true,
)

internal val NotPromptOptions = "rules"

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
            export("ExportedPromptOptions"),
        )
        assertEquals("{}", OpenUIPromptOptions().toValue().toJson())
    }

    @Test
    fun aMissingOrWrongPromptOptionsNamesTheProblem() {
        val missing = assertFailsWith<IllegalArgumentException> { export("AppPromptOptions") }
        assertTrue(missing.message!!.contains("must be next to the library"), missing.message)
        val wrong = assertFailsWith<IllegalArgumentException> { export("NotPromptOptions") }
        assertTrue(wrong.message!!.contains("is not an OpenUIPromptOptions"), wrong.message)
    }
}
