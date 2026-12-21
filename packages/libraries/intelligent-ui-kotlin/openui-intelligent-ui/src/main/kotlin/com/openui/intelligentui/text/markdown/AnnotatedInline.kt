package com.openui.intelligentui.text.markdown

import com.openui.intelligentui.webUrl
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em

/**
 * Converts parsed spans into drawable Compose text. Consecutive runs in a label get one link
 * across formatting changes. Supply the surrounding view's [linkColor] and [codeBackground].
 * By default CSS prose whitespace collapses. Set [preserveLines] for Text-style explicit line
 * breaks, or pass null to leave whitespace verbatim when combining independently parsed slots.
 */
internal fun List<InlineSpan>.toAnnotatedString(
    linkColor: Color,
    codeBackground: Color,
    preserveLines: Boolean? = false,
    boldWeight: FontWeight = FontWeight(640),
): AnnotatedString {
    val runs = if (preserveLines == null) this else collapseInlineWhitespace(preserveLines)
    return AnnotatedString.Builder().apply {
        var start = 0
        while (start < runs.size) {
            val url = runs[start].url?.let(::webUrl)
            var end = start + 1
            if (url != null) {
                while (end < runs.size && runs[end].link === runs[start].link) end++
                withLink(LinkAnnotation.Url(url)) {
                    for (index in start until end) appendRun(runs[index], linkColor, codeBackground, boldWeight, isLink = true)
                }
            } else {
                appendRun(runs[start], Color.Unspecified, codeBackground, boldWeight, isLink = false)
            }
            start = end
        }
    }.toAnnotatedString()
}

private fun AnnotatedString.Builder.appendRun(
    span: InlineSpan,
    linkColor: Color,
    codeBackground: Color,
    boldWeight: FontWeight,
    isLink: Boolean,
) {
    val code = InlineStyle.Code in span.styles
    val decoration = buildList {
        if (InlineStyle.Strike in span.styles) add(TextDecoration.LineThrough)
        if (isLink) add(TextDecoration.Underline)
    }
    val style = SpanStyle(
        color = linkColor,
        background = if (code) codeBackground else Color.Unspecified,
        fontWeight = boldWeight.takeIf { InlineStyle.Bold in span.styles },
        fontStyle = FontStyle.Italic.takeIf { InlineStyle.Italic in span.styles },
        fontFamily = FontFamily.Monospace.takeIf { code },
        fontSize = if (code) 0.88.em else TextUnit.Unspecified,
        textDecoration = TextDecoration.combine(decoration).takeIf { decoration.isNotEmpty() },
    )
    withStyle(style) { append(span.text) }
}

/** Collapses CSS whitespace across span boundaries, retaining the first space's formatting. */
internal fun List<InlineSpan>.collapseInlineWhitespace(preserveLines: Boolean): List<InlineSpan> = buildList {
    var pending: InlineSpan? = null
    var atStart = true
    var previousCR = false
    for (span in this@collapseInlineWhitespace) {
        var index = 0
        while (index < span.text.length) {
            val char = span.text[index]
            if (char == '\n' && previousCR) {
                previousCR = false
                index++
                continue
            }
            previousCR = char == '\r'
            if (char == '\r' || char == '\n' || char == ' ' || char == '\t' || char == '\u000C') {
                if (preserveLines && (char == '\r' || char == '\n')) {
                    add(span.copy(text = "\n"))
                    atStart = true
                    pending = null
                } else if (!atStart && pending == null) {
                    pending = span.copy(text = " ")
                }
                index++
            } else {
                val start = index++
                while (index < span.text.length && span.text[index] !in " \t\r\n\u000C") index++
                pending?.let(::add)
                pending = null
                atStart = false
                add(span.copy(text = span.text.substring(start, index)))
            }
        }
    }
}
