package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.semantics.SemanticsProperties
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

private fun markdownProgram(text: String): String =
    "root = Col([Markdown(${OpenUIValue.of(text).toJson()})])"

@RunWith(RobolectricTestRunner::class)
class MarkdownViewTest {
    @Test
    fun rendersTheGalleryExample() = screen {
        show(Render.example("Markdown-1"))
        assertEquals(emptyList(), lastErrors)
        val visible = texts()
        for (text in listOf(
            "Sourdough basics", "A starter is flour and water kept alive with regular feeds.",
            "•", "100 g starter", "1.", "Mix and rest an hour.",
            "Bread is the warmest, kindest of all words.", "hydration = water / flour",
            "Step", "Time", "Rest", "60 min",
        )) {
            assertTrue(text in visible, "Missing text: $text")
        }
        val heading = withText("Sourdough basics").single()
        assertTrue(heading.config.contains(SemanticsProperties.Heading))
    }

    @Test
    fun streamedBlocksMatchFinishedBlocks() = screen {
        val source = markdownProgram(
            "# Title\n\n7) Start\n  continuation\n2. Next\n\n---\n\n" +
                "| A | B |\n| --- | --- |\n| Only |\n| One | Two | Three |\n\n" +
                "```\n    **literal**",
        )
        stream(source, step = 1)
        val streamed = texts()
        assertEquals(emptyList(), lastErrors)
        assertEquals(
            listOf("Title", "7.", "Start continuation", "8.", "Next", "A", "B",
                "Only", "One", "Two", "Three", "    **literal**"),
            streamed,
        )
        show(source)
        assertEquals(streamed, texts())
    }

    @Test
    fun wideCodeAndTableHaveIndependentHorizontalScroll() = screen(width = 140) {
        val wide = "wide".repeat(30)
        show(markdownProgram("```\n$wide\n```\n\n| $wide | B |\n| --- | --- |\n| A | C |"))
        assertEquals(emptyList(), lastErrors)
        val ranges = nodes().mapNotNull { prop(it, SemanticsProperties.HorizontalScrollAxisRange) }
        assertEquals(2, ranges.size)
        assertTrue(ranges.all { it.maxValue() > 0f })
    }

    @Test
    fun shortHeadersShareTracksAndBodyTextWraps() = screen(width = 240) {
        val words = "Several short words fit this column when given another line"
        show(markdownProgram("| Key | Value |\n| --- | --- |\n| First | $words |\n| Next | Short |"))
        assertEquals(emptyList(), lastErrors)
        val wrapped = withText(words).single().boundsInRoot
        val right = withText("Value").single().boundsInRoot
        val short = withText("Short").single().boundsInRoot
        assertEquals(right.left, wrapped.left)
        assertEquals(right.left, short.left)
        assertTrue(wrapped.height > 2 * short.height)
        assertTrue(nodes().none { (prop(it, SemanticsProperties.HorizontalScrollAxisRange)?.maxValue() ?: 0f) > 0f })
    }
}
