// Pressable: upstream's lib/Pressable over components/Pressable (pressable.styles.ts). A gap-less
// column with the tile's padding, background and radius (lg by default); on a raw background the ink
// inside flips as in a Box. An ink wash on hover (5%) and press (8%) with a small scale (1.01, 0.98);
// a selected tile keeps a 6% wash, a hairline ring at 20% ink and an 18dp check badge 8dp from its
// top-right corner. A checklist tile (one holding a Row) shows its own check, so selection adds no
// wash, ring or badge and it never scales. A control inside keeps its own presses: the innermost
// clickable takes them. The press message is the tile's text (upstream's `textOf`).
package com.openui.intelligentui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIActionPlan
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue

/**
 * True inside a Pressable: a struck-through Text there without a colour of its own is muted (upstream's
 * `.openui-intelligent-text[style*="line-through"]` rule, a done item of a checklist).
 */
internal val LocalOIUInsidePressable = compositionLocalOf { false }

/** Makes any content clickable, such as a tile or a swatch. Needs an action. */
@OpenUIName("Pressable")
@OpenUIComponent
@Composable
public fun OIUPressable(
    children: List<OIUNode>,
    modifier: Modifier = Modifier,
    action: OpenUIActionPlan? = null,
    selected: Boolean? = null,
    padding: Double? = null,
    background: OIUColor? = null,
    radius: OIURadius? = null,
) {
    val theme = IntelligentUITheme.current
    val run = rememberRunAction()
    val enabled = oiuEnabled()
    val look = remember(selected, children) {
        OIUPressableLook(selected = selected == true, checklist = children.flattened().any { it.typeName == "Row" })
    }
    val shape = theme.shape(radius) ?: RoundedCornerShape(theme.radii.lg)
    // The wash, ring and badge follow the flipped ink on a raw background, the tick its contrast.
    val on = theme.onBackground(background).colors
    val ink = on.ink
    val tick = on.onInk
    val interaction = remember { MutableInteractionSource() }
    val press = interaction.oiuPressState()
    val easing = remember { CubicBezierEasing(0f, 0f, 0.58f, 1f) }   // CSS ease-out
    val wash = animateFloatAsState(look.wash(press, enabled), tween(120, easing = easing), label = "wash")
    val scale = animateFloatAsState(look.scale(press, enabled), tween(120, easing = easing), label = "scale")
    Box(
        modifier
            .scale(scale.value)
            .oiuPressable(
                // Needs an action: without one a press does nothing. The message is read when pressed.
                onClick = { run(pressText(children), action, sendLabel = false) },
                enabled = enabled,
                shape = shape,
                interactionSource = interaction,
                indication = rememberOIUPressIndication(shape, wash = false),
            )
            .then(if (selected != null) Modifier.semantics { this.selected = selected } else Modifier),
    ) {
        Column(
            Modifier
                .then(theme.bg(background)?.let { Modifier.background(it, shape) } ?: Modifier)
                .drawWithContent {
                    drawContent()
                    val outline = shape.createOutline(size, layoutDirection, this)
                    if (wash.value > 0f) drawOutline(outline, ink.copy(alpha = ink.alpha * wash.value))
                }
                .then(if (look.ring) Modifier.border(1.dp, ink.copy(alpha = ink.alpha * 0.2f), shape) else Modifier)
                .padding(space(padding) ?: 0.dp),
        ) {
            OIUOnBackground(background) {
                CompositionLocalProvider(LocalOIUInsidePressable provides true) { OIUNodes(children) }
            }
        }
        if (look.badge) {
            PressableBadge(fill = ink, tick = tick, modifier = Modifier.align(Alignment.TopEnd).padding(OIUPressableLook.BadgeInset))
        }
    }
}

/** Pressable's wash, ring, badge and scale. */
@Immutable
internal data class OIUPressableLook(val selected: Boolean, val checklist: Boolean) {
    /** The ink wash's opacity. */
    fun wash(press: OIUPressState, enabled: Boolean): Float = when {
        selected && checklist -> 0f
        enabled && press.pressed -> 0.08f
        enabled && press.hovered -> 0.05f
        selected -> 0.06f
        else -> 0f
    }

    fun scale(press: OIUPressState, enabled: Boolean): Float = when {
        !enabled || checklist -> 1f
        press.pressed -> 0.98f
        press.hovered -> 1.01f
        else -> 1f
    }

    val ring: Boolean get() = selected && !checklist
    val badge: Boolean get() = selected && !checklist

    companion object {
        val Badge: Dp = 18.dp
        val BadgeInset: Dp = 8.dp
        val Tick: Dp = 12.dp
    }
}

/** The selected tile's ink badge with upstream's 12dp tick. */
@Composable
private fun PressableBadge(fill: Color, tick: Color, modifier: Modifier = Modifier) {
    Canvas(modifier.size(OIUPressableLook.Badge).background(fill, CircleShape)) {
        val unit = OIUPressableLook.Tick.toPx() / 12f
        val left = (size.width - OIUPressableLook.Tick.toPx()) / 2
        val top = (size.height - OIUPressableLook.Tick.toPx()) / 2
        val path = Path().apply {
            moveTo(left + 2.5f * unit, top + 6.2f * unit)
            lineTo(left + 4.8f * unit, top + 8.5f * unit)
            lineTo(left + 9.5f * unit, top + 3.5f * unit)
        }
        drawPath(path, tick, style = Stroke(width = 1.8f * unit, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

// ---- The press message ----

private const val PRESS_TEXT_LIMIT = 120

/**
 * A Pressable's action message: upstream's `textOf(element)`, the tile's text with whitespace
 * collapsed, cut to 120 UTF-16 units. Upstream reads the rendered `innerText`; here it is read from
 * the components the tile holds: the text the library's components show (Text, Title, Caption,
 * Label, Badge, Link, Quote, Markdown, Code, Math, a List's and ListItem's texts), the labels of
 * buttons and fields, a Popover's trigger and a Flashcard's front, through every container's
 * children. Icons, images and drawings have no text.
 */
internal fun pressText(nodes: List<OIUNode>): String {
    val words = ArrayList<String>()
    var length = 0
    fun add(text: String) {
        for (word in text.split(WHITESPACE)) {
            if (word.isEmpty()) continue
            words.add(word)
            length += word.length + 1
        }
    }
    fun visit(v: OpenUIValue?, depth: Int) {
        if (v == null || length > PRESS_TEXT_LIMIT || depth > 64) return
        when (v) {
            is OpenUIArray -> v.items.forEach { visit(it, depth + 1) }
            is OpenUIElement -> visitElement(v, depth, ::add, ::visit)
            is OpenUIObject -> Unit
            else -> if (!v.isNull) add(v.toJsString())
        }
    }
    nodes.forEach { visit(it.value, 0) }
    val joined = words.joinToString(" ")
    if (joined.length <= PRESS_TEXT_LIMIT) return joined
    // A cut through a surrogate pair drops the lone half.
    val end = if (joined[PRESS_TEXT_LIMIT - 1].isHighSurrogate()) PRESS_TEXT_LIMIT - 1 else PRESS_TEXT_LIMIT
    return joined.substring(0, end)
}

private val WHITESPACE = Regex("\\s+")

private val CONTROLS = setOf("Button", "Checkbox", "Input", "TextArea", "Select", "Slider", "RadioGroup", "DatePicker", "Timer")
private val SILENT = setOf("Icon", "IconButton", "Image", "Svg", "Chart", "Celebration", "Divider", "Spacer")

private fun visitElement(e: OpenUIElement, depth: Int, add: (String) -> Unit, visit: (OpenUIValue?, Int) -> Unit) {
    val props = e.props
    fun text(key: String) { props[key]?.stringOrNull()?.let(add) }
    when (e.typeName) {
        in SILENT -> Unit
        in CONTROLS -> text("label")
        "Title", "Caption", "Label", "Badge", "Link", "Markdown", "SvgText" -> text("text")
        "Text" -> visit(props["text"], depth + 1)
        "Quote" -> { text("text"); text("cite") }
        "Code" -> text("code")
        "Math" -> text("tex")
        "Popover" -> visit(props["trigger"], depth + 1)
        "Flashcard" -> visit(props["front"], depth + 1)
        "ListItem" -> { text("title"); text("description"); visit(props["children"], depth + 1) }
        "List" -> (props["items"] as? OpenUIArray)?.items?.forEach { item ->
            when (item) {
                is OpenUIElement -> visitElement(item, depth + 1, add, visit)
                is OpenUIObject -> { item["title"]?.stringOrNull()?.let(add); item["description"]?.stringOrNull()?.let(add) }
                else -> visit(item, depth + 1)
            }
        }
        else -> visit(props["children"], depth + 1)
    }
}
