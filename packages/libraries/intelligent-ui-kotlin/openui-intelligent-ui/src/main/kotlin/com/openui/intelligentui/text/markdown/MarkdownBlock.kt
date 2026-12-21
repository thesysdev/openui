package com.openui.intelligentui.text.markdown

import androidx.compose.runtime.Immutable
import com.openui.intelligentui.JsWhitespace

/** Parsed inline content and its original Markdown source. */
@Immutable
internal data class MarkdownText(val source: String) {
    val spans: List<InlineSpan> = parseInline(source)
}

/**
 * Flat Markdown blocks in display order, with their upstream top spacing in dp. Immutable values
 * compared by content: a streamed text is parsed again on every chunk, and the blocks that did not
 * change equal the ones already drawn, so Compose skips them.
 */
@Immutable
internal sealed interface MarkdownBlock {
    val gapBeforeDp: Int

    data class Heading(val level: Int, val content: MarkdownText, override val gapBeforeDp: Int) : MarkdownBlock {
        val accessibilityLevel: Int get() = level + 1
    }

    data class Paragraph(val content: MarkdownText, override val gapBeforeDp: Int) : MarkdownBlock
    data class Quote(val content: MarkdownText, override val gapBeforeDp: Int) : MarkdownBlock
    data class Code(val text: String, override val gapBeforeDp: Int) : MarkdownBlock

    /** [start] is null for a bullet list. Each item carries its ready-to-draw marker. */
    data class Listing(val start: Long?, val items: List<Item>, override val gapBeforeDp: Int) : MarkdownBlock {
        @Immutable
        data class Item(val marker: String, val content: MarkdownText)
    }

    data class Rule(override val gapBeforeDp: Int) : MarkdownBlock {
        val gapAfterDp: Int get() = 20
    }

    /** [head] and [rows] retain source cell counts. [grid] pads all rows, starting with the header. */
    data class Table(
        val head: List<MarkdownText>,
        val rows: List<List<MarkdownText>>,
        override val gapBeforeDp: Int,
    ) : MarkdownBlock {
        val grid: List<List<MarkdownText>> = (listOf(head) + rows).let { all ->
            val columns = all.maxOf { it.size }
            val empty = MarkdownText("")
            // A wide streamed row can add many empty positions to earlier rows.
            // Keep those positions virtual so parsing stays proportional to the source.
            all.map { row ->
                if (row.size == columns) row else object : AbstractList<MarkdownText>() {
                    override val size: Int = columns

                    override fun get(index: Int): MarkdownText {
                        if (index !in indices) throw IndexOutOfBoundsException("Cell index: $index")
                        return row.getOrElse(index) { empty }
                    }
                }
            }
        }
    }
}

internal const val JS_SPACE: String = "[\\u0009-\\u000D \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"

/** JavaScript's whitespace (`\s`, `trim`): one definition for the library ([JsWhitespace]). */
internal fun Char.isJsSpace(): Boolean = JsWhitespace.isWhitespace(this)

private val heading = Regex("(#{1,4})$JS_SPACE+([^\\r\\n\\u2028\\u2029]*)")
private val listItem = Regex("$JS_SPACE{0,3}(?:[-*+]|([0-9]+)[.)])$JS_SPACE+([^\\r\\n\\u2028\\u2029]*)")
private val separatorCell = Regex(":?-+:?")

private fun String.cells(): List<String> =
    trim(Char::isJsSpace).removePrefix("|").removeSuffix("|").split('|').map { it.trim(Char::isJsSpace) }

private fun String.isRule(): Boolean {
    val mark = firstOrNull()
    return mark != null && mark in "-*_" && count { it == mark } >= 3 && all { it == mark || it.isJsSpace() }
}

/**
 * Parses upstream's flat dialect. Headings have one to four hashes. Lists use bullets or
 * decimal markers with a period or closing parenthesis. Quotes and continuation lines join
 * with spaces. Rules and pipe tables open at block boundaries, and table alignment markers
 * only identify the separator. Backtick fences preserve literal body text through end of input.
 * Each prose field contains parsed spans, ready for [toAnnotatedString].
 */
internal fun parseMarkdown(text: String): List<MarkdownBlock> {
    val lines = text.replace("\r\n", "\n").replace('\r', '\n').split('\n')
    val leading = lines.map { it.trimStart(Char::isJsSpace) }
    val headings = lines.map(heading::matchEntire)
    val items = lines.map(listItem::matchEntire)
    val blocks = mutableListOf<MarkdownBlock>()
    var index = 0
    while (index < lines.size) {
        val line = leading[index]
        if (line.isEmpty()) {
            index++
            continue
        }
        val previous = blocks.lastOrNull()
        val gap = when (previous) {
            null -> 0
            is MarkdownBlock.Heading -> 8
            else -> 12
        }
        val title = headings[index]
        val item = items[index]
        blocks += when {
            line.startsWith("```") -> {
                val start = ++index
                while (index < lines.size && !leading[index].startsWith("```")) index++
                MarkdownBlock.Code(lines.subList(start, index).joinToString("\n"), gap).also { index++ }
            }
            title != null -> {
                index++
                MarkdownBlock.Heading(title.groupValues[1].length, MarkdownText(title.groupValues[2]), if (gap == 12) 26 else gap)
            }
            line.isRule() -> {
                index++
                MarkdownBlock.Rule(if (gap == 8) 8 else 20)
            }
            '|' in line && lines.getOrNull(index + 1)?.cells()?.all(separatorCell::matches) == true -> {
                val head = line.cells().map(::MarkdownText)
                val rows = mutableListOf<List<MarkdownText>>()
                index += 2
                while (index < lines.size && '|' in lines[index]) {
                    rows += lines[index++].cells().map(::MarkdownText)
                }
                MarkdownBlock.Table(head, rows, gap)
            }
            line.startsWith('>') -> {
                val body = buildString {
                    while (index < lines.size && leading[index].startsWith('>')) {
                        val current = leading[index++]
                        append(current, if (current.getOrNull(1)?.isJsSpace() == true) 2 else 1, current.length)
                        if (leading.getOrNull(index)?.startsWith('>') == true) append(' ')
                    }
                }
                MarkdownBlock.Quote(MarkdownText(body), gap)
            }
            item != null -> {
                val digits = item.groups[1]?.value
                // Same safe-integer limit and fallback as the Swift port.
                val start = digits?.let { it.toLongOrNull()?.takeIf { n -> n <= 9_007_199_254_740_991L } ?: 1L }
                val bodies = mutableListOf(StringBuilder(item.groupValues[2]))
                index++
                while (index < lines.size) {
                    val sibling = items[index]
                    if (sibling != null && (sibling.groups[1] != null) == (start != null)) {
                        bodies += StringBuilder(sibling.groupValues[2])
                    } else if (leading[index].isNotEmpty() && lines[index].length - leading[index].length >= 2) {
                        bodies.last().append(' ').append(leading[index].trimEnd(Char::isJsSpace))
                    } else break
                    index++
                }
                val entries = bodies.mapIndexed { offset, body ->
                    MarkdownBlock.Listing.Item(start?.let { "${it + offset}." } ?: "•", MarkdownText(body.toString()))
                }
                MarkdownBlock.Listing(start, entries, if (previous is MarkdownBlock.Paragraph) 6 else gap)
            }
            else -> {
                val start = index++
                // Rules and tables cannot interrupt a paragraph.
                while (index < lines.size && leading[index].isNotEmpty() &&
                    !leading[index].startsWith('>') && !leading[index].startsWith("```") &&
                    items[index] == null && headings[index] == null
                ) index++
                val body = leading.subList(start, index).joinToString(" ") { it.trimEnd(Char::isJsSpace) }
                MarkdownBlock.Paragraph(MarkdownText(body), gap)
            }
        }
    }
    return blocks
}
