package com.openui.intelligentui

import com.openui.compose.OpenUIPromptOptions
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The library's prompt options: each example program (after its `Example n: ...:` line) draws on the
 * real library with no error, and no rule or example names a component this library leaves out.
 */
@RunWith(RobolectricTestRunner::class)
class PromptOptionsTest {
    private val options = OpenUIPromptOptions.IntelligentUI

    @Test
    fun theExamplesDrawWithNoError() {
        assertEquals(3, options.examples.size)
        assertEquals(true, options.bindings)
        for (example in options.examples) screen(width = 800) {
            show(example.substringAfter(":\n\n"))
            assertEquals(emptyList(), lastErrors.map { "${it.code.wire}: ${it.component}" }, example)
            assertTrue(texts().isNotEmpty(), example)
        }
    }

    @Test
    fun nothingNamesAComponentThisLibraryLeavesOut() {
        for (text in options.additionalRules + options.examples) {
            assertFalse("HtmlView" in text || "YouTube" in text, text)
        }
    }
}
