// Text: upstream's lib/Text over components/Text. A paragraph with the inline marks at one of four sizes
// (or the inherited one), line height 1.6, in the inherited colour unless coloured, with a weight,
// italic, line-through, tabular figures and a line clamp. As a list, its strings join into one
// paragraph; when the list holds components (Icon, Badge, Link, Math...) they flow in the line with
// the words (OIUTextParagraph).
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextDecoration
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Text's sizes. */
public enum class OIUTextSize { xs, sm, md, lg }

/** Text's weights. */
public enum class OIUTextWeight { normal, medium, semibold }

/** Paragraph; supports **bold**, *italic*, `code` and [links](https://…). text may be a list mixing strings and inline components: [Icon("clock", "sm"), " 25 min · ", Badge("Easy")]. */
@OpenUIName("Text")
@OpenUIComponent
@Composable
public fun OIUText(
    text: OIUSlot,
    modifier: Modifier = Modifier,
    size: OIUTextSize? = null,
    color: OIUColor? = null,
    weight: OIUTextWeight? = null,
    italic: Boolean? = null,
    lineThrough: Boolean? = null,
    tabularNums: Boolean? = null,
    maxLines: Double? = null,
) {
    val theme = IntelligentUITheme.current
    val inherited = inheritedTextStyle
    val sized = when (size) {
        OIUTextSize.xs -> theme.typography.textXs
        OIUTextSize.sm -> theme.typography.textSm
        OIUTextSize.md -> theme.typography.textMd
        OIUTextSize.lg -> theme.typography.textLg
        null -> inherited.lineHeightFactor(1.6f)
    }
    // A card sizes its text (card.styles.ts, flow.styles.ts `cardSizedType`): body text, a subtitle.
    val style = sized.copy(
        color = when {
            color != null -> theme.fg(color, inherited.color) ?: inherited.color
            // Done, in a Pressable (a checklist): upstream's pressable.styles.ts mutes it.
            lineThrough == true && LocalOIUInsidePressable.current -> theme.colors.muted
            else -> inherited.color
        },
        fontWeight = when (weight) {
            OIUTextWeight.normal -> theme.typography.normal
            OIUTextWeight.medium -> theme.typography.medium
            OIUTextWeight.semibold -> theme.typography.semibold
            // Upstream sets no weight without one: the paragraph inherits it.
            null -> inherited.fontWeight
        },
        fontStyle = if (italic == true) FontStyle.Italic else null,
        textDecoration = if (lineThrough == true) TextDecoration.LineThrough else null,
        fontFeatureSettings = if (tabularNums == true) "tnum" else null,
    ).withCardText(colored = color != null)
    val lines = lineClamp(maxLines)
    when (text) {
        is OIUSlot.Text -> ClampedInlineText(text.v, style, lines, modifier)
        is OIUSlot.Nodes -> {
            val parts = text.v.flattened()
            if (parts.any { it.typeName != null }) {
                OIUTextParagraph(parts, style, lines, modifier)
            } else {
                // Only words: one paragraph of them, as upstream's run of inline() fragments.
                ClampedInlineText(parts.joinToString("") { it.value.toJsString() }, style, lines, modifier)
            }
        }
    }
}

/** `-webkit-line-clamp` as upstream sets it: a positive count, rounded; null for none. */
internal fun lineClamp(maxLines: Double?): Int? =
    maxLines?.takeIf { it.isFinite() && it > 0 }?.let { Math.round(it).toInt() }?.takeIf { it >= 1 }

/** Inline-marked text cut to [lines] lines, an ellipsis ending the last (upstream's `-webkit-line-clamp`). */
@Composable
private fun ClampedInlineText(text: String, style: TextStyle, lines: Int?, modifier: Modifier) {
    OIUInlineText(text, style, modifier, maxLines = lines ?: Int.MAX_VALUE)
}
