package com.openui.intelligentui.text.markdown

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.intelligentui.webUrl
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

@RunWith(RobolectricTestRunner::class)
class MarkdownLogicTest {
    @Test
    fun everyBlockHasTheUpstreamStructureAndSpacing() {
        val source = """
            # Head one
            Paragraph **bold**, *italic*, ~~strike~~ and `inline`.
            - Bullet
              continued
            * Another
            + Last

            7) Ordered
            1. Next

            > Quoted
            > lines

            ```swift
                let value = 42
            ```

            | Name | Value |
            | ---: | :--- |
            | Answer | 42 |

            _ _ _
            ## Head two
            ### Head three
            #### Head four
        """.trimIndent()
        val blocks = parseMarkdown(source)
        val bullet = MarkdownBlock.Listing(null, listOf("Bullet continued", "Another", "Last").map {
            MarkdownBlock.Listing.Item("•", MarkdownText(it))
        }, 6)
        val ordered = MarkdownBlock.Listing(7, listOf(
            MarkdownBlock.Listing.Item("7.", MarkdownText("Ordered")),
            MarkdownBlock.Listing.Item("8.", MarkdownText("Next")),
        ), 12)
        assertEquals(listOf(
            MarkdownBlock.Heading(1, MarkdownText("Head one"), 0),
            MarkdownBlock.Paragraph(MarkdownText("Paragraph **bold**, *italic*, ~~strike~~ and `inline`."), 8),
            bullet,
            ordered,
            MarkdownBlock.Quote(MarkdownText("Quoted lines"), 12),
            MarkdownBlock.Code("    let value = 42", 12),
            MarkdownBlock.Table(
                listOf("Name", "Value").map { MarkdownText(it) },
                listOf(listOf("Answer", "42").map { MarkdownText(it) }),
                12,
            ),
            MarkdownBlock.Rule(20),
            MarkdownBlock.Heading(2, MarkdownText("Head two"), 26),
            MarkdownBlock.Heading(3, MarkdownText("Head three"), 8),
            MarkdownBlock.Heading(4, MarkdownText("Head four"), 8),
        ), blocks)
        assertEquals(2, assertIs<MarkdownBlock.Heading>(blocks.first()).accessibilityLevel)
        assertEquals(20, assertIs<MarkdownBlock.Rule>(blocks[7]).gapAfterDp)
    }

    @Test
    fun boundariesPreserveStreamingAndRaggedInput() {
        val source = "intro\r\n---\r\n| A | B |\r\n| - | - |\r\n| only |\r\n\r\n" +
            "| A | B |\r\n| - | - |\r\n| only |\r\n| one | two | three |\r\n\r\n" +
            "> first\r  >> second\r\r~~~\r\r````js\rraw *text*\r"
        val blocks = parseMarkdown(source)
        assertEquals(5, blocks.size)
        assertEquals("intro --- | A | B | | - | - | | only |", assertIs<MarkdownBlock.Paragraph>(blocks[0]).content.source)
        val table = assertIs<MarkdownBlock.Table>(blocks[1])
        assertEquals(listOf("A", "B"), table.head.map { it.source })
        assertEquals(listOf(listOf("only"), listOf("one", "two", "three")), table.rows.map { row -> row.map { it.source } })
        assertEquals(
            listOf(listOf("A", "B", ""), listOf("only", "", ""), listOf("one", "two", "three")),
            table.grid.map { row -> row.map { it.source } },
        )
        assertEquals("first > second", assertIs<MarkdownBlock.Quote>(blocks[2]).content.source)
        assertEquals("~~~", assertIs<MarkdownBlock.Paragraph>(blocks[3]).content.source)
        assertEquals("raw *text*\n", assertIs<MarkdownBlock.Code>(blocks[4]).text)
    }

    @Test
    fun contrivedInputsKeepTheParserMoving() {
        assertEquals(listOf(
            MarkdownBlock.Paragraph(MarkdownText("# first\u2028second"), 0),
            MarkdownBlock.Heading(1, MarkdownText("Next"), 26),
        ), parseMarkdown("# first\u2028second\n# Next"))
        val large = assertIs<MarkdownBlock.Listing>(parseMarkdown("9007199254740992. Large\n1. Next").single())
        assertEquals(1L, large.start)
        assertEquals(listOf("1.", "2."), large.items.map { it.marker })
        val quotes = "> ".repeat(20_000) + "end"
        assertEquals(listOf(
            MarkdownBlock.Quote(MarkdownText(quotes.drop(2)), 0),
            MarkdownBlock.Paragraph(MarkdownText("After"), 12),
        ), parseMarkdown("$quotes\n\nAfter"))
        val list = (0..<128).joinToString("\n") { "  ".repeat(it) + "- item" }
        val items = assertIs<MarkdownBlock.Listing>(parseMarkdown(list).single()).items
        assertEquals(listOf("item", "item" + " - item".repeat(126)), items.map { it.content.source })
        val unmatched = "[".repeat(20_000)
        assertEquals(listOf(InlineSpan(unmatched)), parseInline(unmatched))
    }

    @Test
    fun malformedMarkdownRemainsLiteralWhileStreaming() {
        val paragraphs = listOf("##### Unsupported", "**unclosed [link](oops", "<img src=x> &amp;")
        assertEquals(paragraphs, parseMarkdown(paragraphs.joinToString("\n\n")).map {
            assertIs<MarkdownBlock.Paragraph>(it).content.spans.single().text
        })
        assertIs<MarkdownBlock.Paragraph>(parseMarkdown("A | B\n-| :").single())
        assertIs<MarkdownBlock.Table>(parseMarkdown("A | B\n-| :-").single())
        assertIs<MarkdownBlock.Paragraph>(parseMarkdown("``").single())
        assertEquals("", assertIs<MarkdownBlock.Code>(parseMarkdown("```").single()).text)
    }

    @Test
    fun formattingKeepsCodeLiteralAndStylesLinkLabels() {
        val words = parseInline("A __bold *both*__ ~~gone~~ `*code*` [**site**](https://example.org) [local](/no) <b>x</b>")
        assertEquals("A bold both gone *code* site local <b>x</b>", words.joinToString("") { it.text })
        val tokens = words.associateBy { it.text.trim() }
        assertEquals(setOf(InlineStyle.Bold), tokens.getValue("bold").styles)
        assertEquals(setOf(InlineStyle.Bold, InlineStyle.Italic), tokens.getValue("both").styles)
        assertEquals(setOf(InlineStyle.Strike), tokens.getValue("gone").styles)
        assertEquals(setOf(InlineStyle.Code), tokens.getValue("*code*").styles)
        assertEquals(setOf(InlineStyle.Bold), tokens.getValue("site").styles)
        assertEquals(listOf("https://example.org"), words.mapNotNull { it.url })
    }

    @Test
    fun whitespaceCollapsesAcrossFormattingAndCanPreserveLines() {
        val words = parseInline("  first   **two **\t words \r\n   *third\nline*  ")
        assertEquals("first two words\n*third\nline*", words.collapseInlineWhitespace(true).joinToString("") { it.text })
        assertEquals("first two words *third line*", words.collapseInlineWhitespace(false).joinToString("") { it.text })
        val collapsed = words.collapseInlineWhitespace(true)
        assertEquals(setOf(InlineStyle.Bold), collapsed[3].styles)
        assertEquals(" ", collapsed[3].text)
    }

    @Test
    fun onlyAbsoluteWebDestinationsBecomeLinks() {
        for (value in listOf(
            "/here", "//example.com", "javascript:alert(1)", "file:///tmp/f", "mailto:x@y.com",
            "https://", "https://bad host", "http://example.org:99999", "http://%2Fexample.org",
            "https://[abc]", "http://1.2.3.999", "http://ex%3Aample.org", "http://ex%00ample.org", "https://a.09",
        )) assertNull(webUrl(value), value)

        // Upstream's webUrl returns the trimmed text itself once the URL parser accepts it.
        for (input in listOf(
            "  HTTPS://example.org/a?b=2#c  ", "https:example.org/page", "https:\\example.org\\page", "http://127.1/",
            "http://[::1]:8080/", "https://example.org/a/%2e%2e/b/.", "https://bücher.example/雪%20茶",
        )) assertEquals(input.trim(), webUrl(input), input)
    }

    @Test
    fun composeTextCarriesStylesAndSafeLinkRanges() {
        val words = parseInline("See [**the** *site*](https://example.net) or [here](/no), [local](javascript:no) and ~~`code`~~.")
        val text = words.toAnnotatedString(Color.Blue, Color.Gray)
        assertEquals("See the site or here, local and code.", text.text)
        val link = text.getLinkAnnotations(0, text.length).single()
        assertEquals("the site", text.text.substring(link.start, link.end))
        assertEquals("https://example.net", assertIs<LinkAnnotation.Url>(link.item).url)
        fun styleFor(token: String) = text.spanStyles.first { text.text.substring(it.start, it.end) == token }.item
        assertEquals(FontWeight(640), styleFor("the").fontWeight)
        assertEquals(FontStyle.Italic, styleFor("site").fontStyle)
        assertEquals(Color.Blue, styleFor("site").color)
        assertEquals(FontFamily.Monospace, styleFor("code").fontFamily)
        assertEquals(Color.Gray, styleFor("code").background)
        assertEquals(TextDecoration.LineThrough, styleFor("code").textDecoration)
    }

    @Test
    fun separateLabelsWithTheSameDestinationKeepSeparateLinkRanges() {
        val words = parseInline("[é](https://example.org)[😀](https://example.org)")
        val text = words.toAnnotatedString(Color.Unspecified, Color.Unspecified)
        assertEquals(listOf("é", "😀"), text.getLinkAnnotations(0, text.length).map {
            text.text.substring(it.start, it.end)
        })
        assertEquals(TextDecoration.Underline, text.spanStyles.first().item.textDecoration)
    }
}
