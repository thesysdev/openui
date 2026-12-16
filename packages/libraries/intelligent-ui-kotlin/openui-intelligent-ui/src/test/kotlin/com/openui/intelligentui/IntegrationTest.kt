package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** What the groups hand each other: inline text, card-sized type, the field label, a checklist's done items. */
@RunWith(RobolectricTestRunner::class)
class IntegrationTest {
    /** The laid-out text of the first view showing [text]. */
    private fun Screen.layout(text: String): TextLayoutResult {
        val node = withText(text).first { it.config.contains(SemanticsActions.GetTextLayoutResult) }
        val out = ArrayList<TextLayoutResult>()
        node.config[SemanticsActions.GetTextLayoutResult].action?.invoke(out)
        return out.single()
    }

    @Test
    fun aClampedTextEndsInAnEllipsis() = screen(width = 160) {
        dark = false
        show("root = Col([Text(\"one two three four five six seven eight nine ten\", null, null, null, null, null, null, 1)])")
        val text = layout("one two")
        assertEquals(1, text.lineCount)
        assertEquals(TextOverflow.Ellipsis, text.layoutInput.overflow)
        assertTrue(text.hasVisualOverflow)
    }

    @Test
    fun wordsBesideComponentsTakeTheirInlineMarksAndLinksOpen() = screen {
        dark = false
        show("root = Col([Text([Badge(\"x\"), \" **bold** and [site](https://example.org)\"])])")
        val paragraph = withText("bold and site").single()
        assertFalse(text(paragraph).contains("**"), text(paragraph))
        // The link ends the line: taps from the start reach it, and only it opens anything.
        val bounds = paragraph.boundsInRoot
        var x = bounds.left / 2f + 2f
        while (links.opened.isEmpty() && x < bounds.right / 2f) {
            tap(Offset(x, bounds.center.y / 2f))
            x += 4f
        }
        assertEquals(listOf("https://example.org"), links.opened)
    }

    @Test
    fun aCardSizesTheTypeOfItsTitleSubtitleAndBody() = screen {
        dark = false
        show("root = Col([Card([Title(\"Head\"), Text(\"Sub\"), Text(\"Body\"), Caption(\"Note\", \"danger\")]), Card([Title(\"Top\"), Caption(\"Small\")])])")
        val theme = IntelligentTheme.Light
        assertEquals(14f, layout("Head").layoutInput.style.fontSize.value)
        assertEquals(FontWeight(560), layout("Head").layoutInput.style.fontWeight)
        // A Text under the opening title is its subtitle, muted; card-sized type keeps it at 15.
        val sub = layout("Sub").layoutInput.style
        assertEquals(15f, sub.fontSize.value)
        assertEquals(theme.colors.muted, sub.color)
        assertEquals(15f, layout("Body").layoutInput.style.fontSize.value)
        assertEquals(theme.colors.danger, layout("Note").layoutInput.style.color)
        val small = layout("Small").layoutInput.style
        assertEquals(13f, small.fontSize.value)
        assertEquals(theme.colors.muted, small.color)
    }

    @Test
    fun aFieldLabelIsUpstreams() = screen {
        dark = false
        show("root = Col([Input(\"\", \"Email\")])")
        val label = layout("Email").layoutInput.style
        assertEquals(14f, label.fontSize.value)
        assertEquals(19.6f, label.lineHeight.value, 0.01f)
        assertEquals(FontWeight(560), label.fontWeight)
        assertEquals(IntelligentTheme.Light.colors.ink, label.color)
    }

    @Test
    fun aDoneItemOfAChecklistIsMuted() = screen {
        dark = false
        show(
            "root = Col([Pressable([Row([Text(\"Done\", null, null, null, null, true)])], @ToAssistant(\"x\")), " +
                "Text(\"Struck\", null, null, null, null, true), " +
                "Pressable([Text(\"Red\", null, \"danger\", null, null, true)], @ToAssistant(\"y\"))])",
        )
        val theme = IntelligentTheme.Light
        assertEquals(theme.colors.muted, layout("Done").layoutInput.style.color)
        assertEquals(theme.colors.ink, layout("Struck").layoutInput.style.color)
        assertEquals(theme.colors.danger, layout("Red").layoutInput.style.color)
    }
}
