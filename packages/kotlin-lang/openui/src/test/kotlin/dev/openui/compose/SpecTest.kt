package dev.openui.compose

import java.io.File
import kotlin.test.Test
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/** The generated spec, and library construction errors. */
class SpecTest {
    @Test
    fun writesStandardSpec() {
        val out = System.getenv("OUI_SPEC_OUT") ?: return
        File(out).writeText(basicLibrary().specJson)
    }
}
