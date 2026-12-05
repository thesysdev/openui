// Link: upstream's lib/Link over components/Link. Its text (or, when empty, the URL's host) and a
// north-east arrow, in the inherited type and colour, underlined in the strong border colour (the
// text colour while hovered). A press opens the URL through `LocalUriHandler`, only for an absolute
// http(s) URL (shared/url.ts): anything else draws the text alone, unlinked. The renderer itself
// opens nothing; the app's handler decides.
package com.openui.intelligentui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Opens an http(s) URL in a new tab. */
@OpenUIName("Link")
@OpenUIComponent
@Composable
public fun OIULink(text: String, url: String, modifier: Modifier = Modifier) {
    val style = inheritedTextStyle
    val href = webUrl(url)
    if (href == null) {
        BasicText(text, modifier, style)
        return
    }
    val label = text.ifEmpty { webUrlHost(href).orEmpty() }
    val uriHandler = LocalUriHandler.current
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    val rule = if (hovered) style.color else IntelligentUITheme.colors.borderStrong
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val content = remember(label) {
        buildAnnotatedString {
            append(label)
            appendInlineContent(ARROW, "↗")
        }
    }
    val density = LocalDensity.current
    val arrow = remember(style.color, style.em, density) {
        with(density) {
            val side = (style.em * 0.85f).toDp()
            val gap = 2.dp
            // The arrow is 0.85em square after a 2dp gap (`margin-left: 2px`).
            mapOf(
                ARROW to InlineTextContent(Placeholder((side + gap).toSp(), side.toSp(), PlaceholderVerticalAlign.TextCenter)) {
                    LucideIcon("arrow-up-right", side, style.color, Modifier.padding(start = gap))
                },
            )
        }
    }
    BasicText(
        content,
        modifier
            .clickable(
                interactionSource = interaction,
                indication = rememberOIUPressIndication(wash = false),
                onClickLabel = "Open link",
            ) { uriHandler.openOrIgnore(href) }
            // The label alone, without the arrow's placeholder character.
            .clearAndSetSemantics { this.text = AnnotatedString(label) }
            .drawBehind {
                // `text-underline-offset: 3px` under the label (not under the arrow), line by line.
                val l = layout ?: return@drawBehind
                val thickness = 1.dp.toPx()
                for (line in 0 until l.lineCount) {
                    val start = l.getLineStart(line)
                    val end = minOf(l.getLineEnd(line, visibleEnd = true), label.length)
                    if (end <= start) continue
                    val x1 = l.getHorizontalPosition(start, usePrimaryDirection = true)
                    val x2 = l.getHorizontalPosition(end, usePrimaryDirection = true)
                    val y = l.getLineBaseline(line) + 3.dp.toPx()
                    drawLine(rule, Offset(minOf(x1, x2), y), Offset(maxOf(x1, x2), y), thickness)
                }
            },
        style = style,
        onTextLayout = { layout = it },
        inlineContent = arrow,
    )
}

private const val ARROW = "arrow"
