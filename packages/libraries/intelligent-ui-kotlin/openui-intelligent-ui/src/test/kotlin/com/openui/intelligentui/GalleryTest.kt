package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIError
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Every example program of fixtures/Examples (upstream's gallery, plus one program for each input the
 * gallery had none for) drawn on the real library: shown whole, and streamed a few characters at a
 * time as a model would send it. Each must end with no error but the ones pinned in [expectedErrors].
 */
@RunWith(RobolectricTestRunner::class)
class GalleryTest {
    companion object {
        /** The example programs, by file name without `.oui`, in name order. */
        fun examples(): List<String> {
            val dir = File(checkNotNull(GalleryTest::class.java.getResource("/fixtures/Examples")).toURI())
            return dir.listFiles { f -> f.extension == "oui" }.orEmpty().map { it.nameWithoutExtension }.sorted()
        }

        /**
         * The errors a program is expected to report, as `code: component`. Each is the program's, not the
         * library's:
         * - Chart-8 and Chart-9 are the gallery's "additions to upstream" (radar and radial charts), types
         *   upstream's Chart does not have: the runtime reports the enum mismatch and draws no chart, as
         *   upstream does (the Swift port pins the same two).
         * - Popover-1 is the gallery's own program with a lone component as the trigger
         *   (`Popover(Icon("info", "sm"), ...)`), which upstream's `renderSlot` draws. The slot is
         *   `string | Node[]`: the runtime checks union props and reports a type mismatch, and that Popover
         *   draws nothing (as in the Swift port; README, Differences from upstream).
         */
        val expectedErrors: Map<String, List<String>> = mapOf(
            "Chart-8" to listOf("type-mismatch: Chart"),
            "Chart-9" to listOf("type-mismatch: Chart"),
            "Popover-1" to listOf("type-mismatch: Popover"),
        )

        private fun describe(errors: List<OpenUIError>) = errors.map { "${it.code.wire}: ${it.component}" }
        private fun detail(errors: List<OpenUIError>) = errors.joinToString("\n") { "${it.code.wire} ${it.component} ${it.path}: ${it.message}" }
    }

    @Test
    fun theGalleryHasEveryProgram() {
        assertEquals(66, examples().size)
        assertTrue(examples().containsAll(expectedErrors.keys))
    }

    @Test
    fun everyProgramDrawsWhole() {
        for (name in examples()) screen(width = 800) {
            show(Render.example(name))
            assertEquals(expectedErrors[name].orEmpty(), describe(lastErrors), "$name:\n${detail(lastErrors)}")
            assertTrue(texts().isNotEmpty() || nodes().size > 1, "$name draws nothing")
        }
    }

    @Test
    fun everyProgramDrawsStreamed() {
        for (name in examples()) {
            val whole = screen(width = 800) { show(Render.example(name)); texts() }
            screen(width = 800) {
                stream(Render.example(name), step = 7)
                assertEquals(expectedErrors[name].orEmpty(), describe(lastErrors), "$name:\n${detail(lastErrors)}")
                // Streamed, it ends as it would have been shown whole: no child lost on the way.
                assertEquals(whole, texts(), name)
            }
        }
    }
}
