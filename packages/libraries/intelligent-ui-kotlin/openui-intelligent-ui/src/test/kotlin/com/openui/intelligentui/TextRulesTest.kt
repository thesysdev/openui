package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The Text group's pure rules: URLs, line clamps, preformatted source, List layout, paragraph runs. */
@RunWith(RobolectricTestRunner::class)
class TextRulesTest {
    @Test
    fun webUrlTakesOnlyAbsoluteHttpAndHttpsWithAHost() {
        assertEquals("https://example.com/a?b#c", webUrl("  https://example.com/a?b#c\n"))
        assertEquals("HTTP://Example.COM", webUrl("HTTP://Example.COM"))
        assertEquals("http://[::1]:8080/x", webUrl("http://[::1]:8080/x"))
        assertEquals("http:example.com", webUrl("http:example.com"))   // the URL parser adds the slashes
        for (bad in listOf("", "example.com", "/relative", "javascript:alert(1)", "mailto:a@b.c", "ftp://x.y",
            "https://", "http://exa mple.com", "http://a:99999", "http://a:12x", "http://[zz]/", "http://<b>/")) {
            assertNull(webUrl(bad), bad)
        }
    }

    @Test
    fun webUrlHostIsTheLowerCasedHostName() {
        assertEquals("example.com", webUrlHost("https://user:pw@Example.COM:443/path"))
        assertEquals("[::1]", webUrlHost("http://[::1]/"))
        assertNull(webUrlHost("file:///etc/passwd"))
        assertEquals("127.0.0.1", webUrlHost("http://127.1/"))
        assertEquals("xn--bcher-kva.example", webUrlHost("https://Bücher.example/"))
    }

    @Test
    fun lineClampIsAPositiveRoundedCount() {
        assertEquals(2, lineClamp(2.0))
        assertEquals(3, lineClamp(2.5))
        assertEquals(1, lineClamp(0.6))
        for (none in listOf(null, 0.0, 0.3, -1.0, Double.NaN, Double.POSITIVE_INFINITY)) assertNull(lineClamp(none), "$none")
    }

    @Test
    fun preformattedSourceDropsCarriageReturnsExpandsTabsAndTheFinalNewline() {
        assertEquals("a\nb", preformatted("a\r\nb\n"))
        assertEquals("        x\nab      y", preformatted("\tx\nab\ty"))
        assertEquals("", preformatted("\n"))
        assertEquals("a\n", preformatted("a\n\n"))
    }

    @Test
    fun languageLabelCollapsesWhitespaceAndIsBounded() {
        assertEquals("type script", languageLabel("  type \n\t script "))
        assertEquals(4096, languageLabel("x".repeat(5000)).length)
    }

    @Test
    fun listPlanFollowsUpstreamsLayoutClasses() {
        assertEquals(ListLayout.Dots, ListPlan.of(listOf(null, null), null, false).layout)
        assertEquals(ListLayout.Lane, ListPlan.of(listOf(null), OIUListMarker.number, false).layout)
        assertEquals(ListLayout.Lane, ListPlan.of(listOf(null), OIUListMarker.bullet, true).layout)
        assertEquals(ListLayout.Stack, ListPlan.of(listOf(null), OIUListMarker.none, false).layout)
        // Step chips need a lane even with no marker.
        assertEquals(ListLayout.Lane, ListPlan.of(listOf("1", null), OIUListMarker.none, false).layout)
        // A marker longer than two UTF-16 units is a wide lane.
        val wide = ListPlan.of(listOf("8:00", "10:30"), OIUListMarker.none, true)
        assertEquals(ListLayout.WideTimeline, wide.layout)
        assertTrue(wide.line && wide.rows.all { it.timeDot })
        assertEquals(ListLayout.Wide, ListPlan.of(listOf("Noon"), null, false).layout)
        // An emoji is one character whatever its length: the 24dp lane, not the wide one; with a time, wide.
        assertEquals(ListLayout.Lane, ListPlan.of(listOf("\uD83C\uDF2B\uFE0F", "\uD83D\uDD52"), null, false).layout)
        assertEquals(ListLayout.Lane, ListPlan.of(listOf("\uD83D\uDD52"), null, false).layout)
        assertEquals(ListLayout.Lane, ListPlan.of(listOf("\u26A0\uFE0F"), OIUListMarker.none, false).layout)
        assertEquals(ListLayout.Wide, ListPlan.of(listOf("\uD83C\uDF2B\uFE0F", "9:30"), null, false).layout)
        assertEquals(ListLayout.Wide, ListPlan.of(listOf("\uD83C\uDF2B\uFE0F\uD83C\uDF2B\uFE0F"), null, false).layout)
        // A narrow window: the wide lane is 64 with a gap of 20 (upstream's max-width: 640px).
        val compact = ListPlan.of(listOf("Noon"), null, false, compact = true)
        assertEquals(64f to 20f, compact.lane.value to compact.gap.value)
        assertEquals(76f to 16f, ListPlan.of(listOf("Noon"), null, false).let { it.lane.value to it.gap.value })
        // No line on a timeline without markers.
        assertFalse(ListPlan.of(listOf(null), OIUListMarker.none, true).line)
        // An unmarked row next to a wide one: its marker cell is gone, the body takes the lane.
        val mixed = ListPlan.of(listOf("Morning", null), OIUListMarker.none, false)
        assertEquals(listOf(false, true), mixed.rows.map { it.hidden })
        // An empty marker is no marker.
        assertNull(ListPlan.of(listOf(""), null, false).rows.single().custom)
    }

    @Test
    fun stepMarkersAreOneOrTwoAsciiLettersOrDigits() {
        for (s in listOf("1", "12", "A", "b2")) assertTrue(ListPlan.isStep(s), s)
        for (s in listOf(null, "", "123", "é", "☔", "1.", " 1")) assertFalse(ListPlan.isStep(s), "$s")
    }

    @Test
    fun paragraphRunsNumberComponentsInOrder() {
        val runs = paragraphRuns(listOf(OIUNode.Any(OpenUIValue.of("a ")), OIUNode.Any(OpenUIValue.of(3.0)), OIUNode.Any(OpenUIValue.of(true))))
        assertEquals(listOf(ParagraphRun.Words("a "), ParagraphRun.Words("3"), ParagraphRun.Words("true")), runs)
    }

    @Test
    fun mathIsTheCodeFontAtOnePointOneTwoEm() {
        val code = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 13.sp, lineHeight = 20.sp)
        val style = mathStyle(TextStyle(fontSize = 20.sp), code)
        assertEquals(FontFamily.Monospace, style.fontFamily)
        assertEquals(22.4f, style.fontSize.value, 0.001f)
        assertEquals(TextUnit.Unspecified, style.lineHeight)
    }
}
