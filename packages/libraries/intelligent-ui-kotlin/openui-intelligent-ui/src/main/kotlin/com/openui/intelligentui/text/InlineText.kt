// Upstream's `inline()`: a string with inline Markdown (**bold**, *italic*, `code`, ~~strike~~ and
// [links](https://…)) drawn as one styled text. Links open through Compose's LocalUriHandler, web
// links only.
package com.openui.intelligentui

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import com.openui.intelligentui.text.markdown.InlineSpan
import com.openui.intelligentui.text.markdown.parseInline
import com.openui.intelligentui.text.markdown.toAnnotatedString

/**
 * Draws upstream's inline Markdown in [style], at most [maxLines] lines with an ellipsis after the
 * last (CSS `-webkit-line-clamp`), with web links handled by Compose's local URI handler.
 */
@Composable
internal fun OIUInlineText(text: String, style: TextStyle, modifier: Modifier = Modifier, maxLines: Int = Int.MAX_VALUE) {
    val spans = remember(text) { parseInline(text) }
    BasicText(rememberInlineMarkdown(spans, style), modifier, style, overflow = TextOverflow.Ellipsis, maxLines = maxLines)
}

/** [spans] as styled text in [style] (links in its colour, code on the surface colour), whitespace collapsed as prose. */
@Composable
internal fun rememberInlineMarkdown(spans: List<InlineSpan>, style: TextStyle): AnnotatedString {
    val look = inlineLook(style)
    return remember(spans, look) { look.styled(spans, preserveWhitespace = false) }
}

/** The colours and weight inline marks take here: what [OIUInlineMarks.styled] needs besides the spans. */
@Composable
@ReadOnlyComposable
internal fun inlineLook(style: TextStyle): OIUInlineMarks {
    val theme = IntelligentUITheme.current
    val foreground = style.color.takeIf { it != Color.Unspecified } ?: IntelligentUITheme.contentColor
    return OIUInlineMarks(foreground, theme.colors.surface, theme.typography.semibold)
}

/** How inline marks look in one place: the link colour, the code background and the bold weight. */
internal data class OIUInlineMarks(val link: Color, val codeBackground: Color, val bold: FontWeight) {
    /**
     * [spans] as styled text. [preserveWhitespace] keeps the spaces as written, for a run of words that
     * sits between components in one paragraph; otherwise whitespace collapses as in CSS prose.
     */
    fun styled(spans: List<InlineSpan>, preserveWhitespace: Boolean): AnnotatedString =
        spans.toAnnotatedString(link, codeBackground, preserveLines = if (preserveWhitespace) null else false, boldWeight = bold)
}
