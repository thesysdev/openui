// A Text whose list mixes strings and components: one paragraph in which each component sits in the
// line as a placeholder its own size, centred on the text (upstream's TextInline, `inline-flex` with
// `vertical-align: -0.15em`), and the words wrap around them. Compose's standard pieces do it: the
// components are measured first, the words are laid out by a TextMeasurer with a placeholder of each
// component's measured size, the text is drawn and each component placed in its placeholder's box.
package com.openui.intelligentui

import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import com.openui.intelligentui.text.markdown.parseInline
import kotlin.math.roundToInt

/** One run of a mixed paragraph: words, or the component at [index] among the paragraph's components. */
internal sealed interface ParagraphRun {
    data class Words(val text: String) : ParagraphRun
    data class Part(val index: Int) : ParagraphRun
}

/** [parts] (already flattened) as runs: strings, numbers and booleans as words, components by their order. */
internal fun paragraphRuns(parts: List<OIUNode>): List<ParagraphRun> {
    var index = 0
    return parts.map { if (it.typeName != null) ParagraphRun.Part(index++) else ParagraphRun.Words(it.value.toJsString()) }
}

/** The object replacement character a placeholder stands on in the laid-out text. */
private const val OBJECT = "￼"

/**
 * [parts] (flattened: strings and components) as one paragraph in [style], cut to [lines] lines with an
 * ellipsis. The words take their inline marks (`**bold**`, `code`, links, as [OIUInlineText] draws
 * them); a pressed link opens through the local URI handler. The components draw in the paragraph's
 * type and colour (a Link or an inline Math takes them).
 */
@Composable
internal fun OIUTextParagraph(parts: List<OIUNode>, style: TextStyle, lines: Int?, modifier: Modifier = Modifier) {
    // Keyed by the very values given: the components must be drawn as given (see rememberOIUDraw).
    val same = OIUSameValues(parts)
    val runs = remember(same) { paragraphRuns(parts) }
    val components = remember(same) { parts.filter { it.typeName != null } }
    val look = inlineLook(style)
    // Each run of words styled on its own, its spaces kept: the components sit between them.
    val styled = remember(runs, look) {
        runs.map { if (it is ParagraphRun.Words) look.styled(parseInline(it.text), preserveWhitespace = true) else null }
    }
    val words = remember(styled) { styled.filterNotNull().joinToString("") { it.text } }
    val uriHandler = LocalUriHandler.current
    val measurer = rememberTextMeasurer()
    // Written while measuring, read while drawing: a new layout redraws the paragraph.
    var laidOut by remember { mutableStateOf<TextLayoutResult?>(null) }
    Layout(
        content = {
            CompositionLocalProvider(
                LocalOIUTextStyle provides style,
                LocalOIUContentColor provides style.color,
            ) {
                // One box per component, so each is measured and placed on its own placeholder. A
                // statement listed twice in one paragraph draws the same view in both places.
                components.forEachIndexed { i, node -> OIUPlace(i) { OIUNodeItem(node, Modifier.layoutId(i)) } }
            }
        },
        modifier = modifier
            .semantics { text = AnnotatedString(words) }
            .pointerInput(Unit) {
                detectTapGestures { at ->
                    val layout = laidOut ?: return@detectTapGestures
                    val offset = layout.getOffsetForPosition(at)
                    val link = layout.layoutInput.text.getLinkAnnotations(offset, offset + 1).firstOrNull()?.item
                    (link as? LinkAnnotation.Url)?.let { uriHandler.openOrIgnore(it.url) }
                }
            }
            .drawBehind { laidOut?.let { drawText(it) } },
    ) { measurables, constraints ->
        val loose = Constraints(maxWidth = constraints.maxWidth)
        val placeables = arrayOfNulls<Placeable>(components.size)
        for (m in measurables) {
            val i = m.layoutId as? Int ?: continue
            if (i in placeables.indices) placeables[i] = m.measure(loose)
        }
        val text = AnnotatedString.Builder()
        val placeholders = ArrayList<AnnotatedString.Range<Placeholder>>()
        for ((i, run) in runs.withIndex()) {
            when (run) {
                is ParagraphRun.Words -> styled[i]?.let(text::append)
                is ParagraphRun.Part -> {
                    val p = placeables[run.index]
                    val placeholder = Placeholder(
                        (p?.width ?: 0).toSp(),
                        (p?.height ?: 0).toSp(),
                        PlaceholderVerticalAlign.TextCenter,
                    )
                    placeholders.add(AnnotatedString.Range(placeholder, text.length, text.length + OBJECT.length))
                    text.append(OBJECT)
                }
            }
        }
        val result = measurer.measure(
            text.toAnnotatedString(),
            style,
            overflow = TextOverflow.Ellipsis,
            maxLines = lines ?: Int.MAX_VALUE,
            placeholders = placeholders,
            constraints = Constraints(maxWidth = constraints.maxWidth),
            layoutDirection = layoutDirection,
            density = this,
        )
        laidOut = result
        val width = result.size.width.coerceIn(constraints.minWidth, constraints.maxWidth)
        val height = result.size.height.coerceIn(constraints.minHeight, constraints.maxHeight)
        layout(width, height) {
            // A placeholder past the clamp has no box: its component is not placed.
            result.placeholderRects.forEachIndexed { i, rect ->
                val p = placeables.getOrNull(i) ?: return@forEachIndexed
                if (rect != null) p.place(rect.left.roundToInt(), rect.top.roundToInt())
            }
        }
    }
}
