package com.openui.intelligentui.text.markdown

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.intelligentui.webUrl
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

@RunWith(RobolectricTestRunner::class)
class MarkdownReplayTest {
    private fun recording(): OpenUIObject {
        val fixture = assertNotNull(javaClass.getResource("/fixtures/intelligent-ui-markdown.json"))
        return OpenUIValue.fromJson(fixture.readText()) as OpenUIObject
    }

    @Test
    fun replaysPinnedMarkdownBlocksAndInline() {
        val corpus = recording().objects("cases")
        assertEquals(4096, corpus.count { it.string("label") == "seeded" })
        val failures = mutableListOf<String>()
        for ((index, sample) in corpus.withIndex()) {
            val label = "case $index (${sample.string("label")})"
            val source = sample.string("source")
            try {
                val inline = sample["inline"] as? OpenUIArray
                val blocks = sample["blocks"] as? OpenUIArray
                assertNotNull(inline ?: blocks, label)
                if (inline != null) checkInline(source, inline, label)
                if (blocks != null) {
                    val actual = parseMarkdown(source)
                    val expected = blocks.items.map { it as OpenUIObject }
                    assertEquals(expected.size, actual.size, "$label block count for ${OpenUIValue.of(source).toJson()}")
                    for ((blockIndex, block) in actual.withIndex()) {
                        checkBlock(block, expected[blockIndex], "$label block $blockIndex")
                    }
                }
            } catch (failure: AssertionError) {
                failures += "$label ${OpenUIValue.of(source).toJson()}: ${failure.message}"
            }
        }
        assertEquals(emptyList(), failures, failures.take(12).joinToString("\n"))
    }

    @Test
    fun replaysTextComponentSlots() {
        val components = recording().objects("textComponents")
        assertEquals(setOf("Title", "Text", "Caption", "Quote", "List", "ListItem"), components.map { it.string("component") }.toSet())
        for (component in components) {
            for (part in component.objects("parts")) {
                val inline = part["inline"] as? OpenUIArray
                if (inline == null) {
                    // The Swift replay also pins this component slot. It is drawn by the caller.
                    assertEquals("Badge", part.string("component"))
                    assertEquals("New", part.string("text"))
                } else {
                    assertNull(part["component"])
                    checkInline(part.string("text"), inline, "${component.string("component")}.${component.string("prop")}")
                }
            }
        }
    }

    private fun checkBlock(actual: MarkdownBlock, expected: OpenUIObject, label: String) {
        val kind = when (actual) {
            is MarkdownBlock.Heading -> "h"
            is MarkdownBlock.Paragraph -> "p"
            is MarkdownBlock.Quote -> "quote"
            is MarkdownBlock.Listing -> "list"
            is MarkdownBlock.Code -> "code"
            is MarkdownBlock.Rule -> "hr"
            is MarkdownBlock.Table -> "table"
        }
        assertEquals(expected.string("kind"), kind, label)
        when (actual) {
            is MarkdownBlock.Heading -> {
                assertEquals(expected.number("level").toInt(), actual.level, label)
                checkText(actual.content, expected.obj("content"), label)
            }
            is MarkdownBlock.Paragraph -> checkText(actual.content, expected.obj("content"), label)
            is MarkdownBlock.Quote -> checkText(actual.content, expected.obj("content"), label)
            is MarkdownBlock.Listing -> {
                val start = if (expected["ordered"]?.toJson() == "true") expected.number("start").toLong() else null
                assertEquals(start, actual.start, label)
                checkTexts(actual.items.map { it.content }, expected.objects("items"), label)
            }
            is MarkdownBlock.Code -> assertEquals(expected.string("text"), actual.text, label)
            is MarkdownBlock.Rule -> Unit
            is MarkdownBlock.Table -> {
                checkTexts(actual.head, expected.objects("head"), "$label head")
                val rows = (expected["rows"] as OpenUIArray).items
                assertEquals(rows.size, actual.rows.size, label)
                for ((index, row) in actual.rows.withIndex()) {
                    checkTexts(row, (rows[index] as OpenUIArray).items.map { it as OpenUIObject }, "$label row $index")
                }
            }
        }
    }

    private fun checkTexts(actual: List<MarkdownText>, expected: List<OpenUIObject>, label: String) {
        assertEquals(expected.size, actual.size, label)
        for ((index, text) in actual.withIndex()) checkText(text, expected[index], "$label item $index")
    }

    private fun checkText(actual: MarkdownText, expected: OpenUIObject, label: String) {
        val source = expected.string("text")
        assertEquals(source, actual.source, label)
        assertEquals(checkInline(source, expected["inline"] as OpenUIArray, label), actual.spans, label)
    }

    private fun checkInline(source: String, nodes: OpenUIArray, label: String): List<InlineSpan> {
        val events = mutableListOf<InlineEvent>()
        val expectedEvents = mutableListOf<InlineEvent>()
        val expectedSpans = mutableListOf<InlineSpan>()

        fun visit(node: OpenUIObject, inherited: Set<InlineStyle>, link: InlineLink?) {
            val kind = node.string("kind")
            if (kind == "text") {
                val text = node.string("text")
                expectedEvents += InlineEvent.Text(text)
                expectedSpans += InlineSpan(text, inherited, link)
                return
            }
            val style = when (kind) {
                "strong" -> InlineStyle.Bold
                "em" -> InlineStyle.Italic
                "s" -> InlineStyle.Strike
                "code" -> InlineStyle.Code
                "a" -> null
                else -> error("Unknown fixture token $kind")
            }
            val target = if (kind == "a") node.string("target") else null
            expectedEvents += InlineEvent.Open(style, target)
            val destination = target?.let { InlineLink(assertNotNull(webUrl(it), "$label recorded web target $it")) }
            val styles = style?.let { inherited + it } ?: inherited
            for (child in node.objects("children")) visit(child, styles, destination ?: link)
            expectedEvents += InlineEvent.Close
        }

        for (node in nodes.items) visit(node as OpenUIObject, emptySet(), null)
        val actual = parseInline(source, events::add)
        assertEquals(expectedEvents, events, "$label token boundaries")
        assertEquals(expectedSpans, actual, "$label styled text")
        return actual
    }

    private fun OpenUIObject.string(key: String): String = assertNotNull(this[key]?.stringOrNull(), key)
    private fun OpenUIObject.number(key: String): Double = assertNotNull(this[key]?.numberOrNull(), key)
    private fun OpenUIObject.obj(key: String): OpenUIObject = this[key] as OpenUIObject
    private fun OpenUIObject.objects(key: String): List<OpenUIObject> =
        (this[key] as OpenUIArray).items.map { it as OpenUIObject }
}
