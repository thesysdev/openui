// Popover: upstream's lib/Popover over components/Popover. The trigger is a button; pressing it opens a
// small non-modal panel below it (above when there is no room below), kept 12dp inside the window.
// Focus moves into the panel on open. Escape, or tabbing past the panel's first or last control,
// closes it and returns focus to the trigger; a press outside closes it too. An icon-only trigger is
// named "Show details", which also names the panel.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIValue
import kotlin.math.max
import kotlin.math.min

/** Space kept between the panel and the window's edge, and between the panel and its trigger. */
private val EDGE = 12.dp
private val GAP = 8.dp

/** Shows content in a small panel when the trigger is clicked: a definition, a source, details behind an Icon("info", "sm"). The trigger is text or an Icon, never a Button: it is a button already. */
@OpenUIName("Popover")
@OpenUIComponent
@Composable
public fun OIUPopover(trigger: OIUSlot, content: OIUSlot, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    // Set when the panel closes by the keyboard: focus goes back to the trigger once it has left.
    var refocus by remember { mutableStateOf(false) }
    val triggerFocus = remember { FocusRequester() }
    val words = remember(trigger) { trigger.words().trim() }
    val label = words.ifEmpty { "Show details" }
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    val theme = IntelligentUITheme.current
    LaunchedEffect(open, refocus) {
        if (!open && refocus) {
            triggerFocus.requestFocus()
            refocus = false
        }
    }
    Box(modifier) {
        Row(
            Modifier
                .focusRequester(triggerFocus)
                .oiuPressable(
                    onClick = { open = !open },
                    interactionSource = interaction,
                    shape = RoundedCornerShape(theme.radii.sm),
                    indication = rememberOIUPressIndication(RoundedCornerShape(theme.radii.sm), wash = false),
                )
                .semantics {
                    if (words.isEmpty()) contentDescription = label
                    if (open) collapse { open = false; true } else expand { open = true; true }
                },
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OIUContentColor(if (hovered) theme.colors.muted else IntelligentUITheme.contentColor) {
                OIUPlace("trigger") { PopoverTrigger(trigger) }
            }
        }
        if (open) {
            val density = LocalDensity.current
            val position = remember(density) { with(density) { PanelPosition(GAP.roundToPx(), EDGE.roundToPx()) } }
            Popup(
                popupPositionProvider = position,
                onDismissRequest = { open = false },
                properties = PopupProperties(focusable = true),
            ) {
                PopoverPanel(content, label) {
                    open = false
                    refocus = true
                }
            }
        }
    }
}

/** Below the trigger, or above when there is no room below and there is room above; kept inside the window. */
@Immutable
internal class PanelPosition(private val gap: Int, private val edge: Int) : PopupPositionProvider {
    override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
        val (w, h) = popupContentSize
        val fitsBelow = anchorBounds.bottom + gap + h <= windowSize.height - edge
        val fitsAbove = anchorBounds.top - gap - h >= edge
        val top = if (!fitsBelow && fitsAbove) anchorBounds.top - gap - h else anchorBounds.bottom + gap
        val start = if (layoutDirection == LayoutDirection.Ltr) anchorBounds.left else anchorBounds.right - w
        val left = min(max(edge, start), windowSize.width - w - edge)
        return IntOffset(max(edge, left), top)
    }
}

/** The open panel: 14/1.5 text in ink on the canvas, 12 by 14 padding, a border, the lg radius and the shadow, a column with an 8dp gap. */
@Composable
private fun PopoverPanel(content: OIUSlot, label: String, leave: () -> Unit) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.lg)
    val window = LocalWindowInfo.current.containerDpSize.width
    val first = remember { FocusRequester() }
    var entered by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { first.requestFocus() }
    val style = theme.typography.body.copy(fontSize = 14.sp, lineHeight = 21.sp, fontWeight = FontWeight(440), color = theme.colors.ink)
    Column(
        Modifier
            .widthIn(max = panelMaxWidth(window))
            .oiuShadow(theme.shadow, shape)
            .clip(shape)
            .background(theme.colors.canvas, shape)
            .border(1.dp, theme.colors.border, shape)
            .semantics { paneTitle = label }
            .onPreviewKeyEvent { event ->
                if (event.type == KeyEventType.KeyDown && event.key == Key.Escape) {
                    leave()
                    true
                } else {
                    false
                }
            },
    ) {
        // Focus stops before and after the content: Shift-Tab back to the first after entering, or Tab
        // on to the last, leaves the panel (upstream closes when focus would tab out of it).
        FocusBoundary(Modifier.focusRequester(first).onFocusChanged { if (it.isFocused) { if (entered) leave() else entered = true } })
        CompositionLocalProvider(LocalOIUTextStyle provides style, LocalOIUCardText provides null, LocalOIUOpeningRow provides false, LocalOIUCell provides false) {
            OIUContentColor(theme.colors.ink) {
                val padded = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                when (content) {
                    is OIUSlot.Text -> OIUInlineText(content.v, style, padded)
                    is OIUSlot.Nodes -> OIUPanel(content.v, OIUPanelSpec(row = false, gap = GAP, align = OIUAlign.start), padded)
                }
            }
        }
        FocusBoundary(Modifier.onFocusChanged { if (it.isFocused) leave() })
    }
}

/** Upstream's `min(280px, 100vw - 24px)`, the window standing in for the viewport. */
internal fun panelMaxWidth(window: Dp): Dp = minOf(280.dp, window - EDGE * 2).coerceAtLeast(1.dp)

@Composable
private fun FocusBoundary(modifier: Modifier) {
    Box(modifier.size(1.dp).focusable().clearAndSetSemantics { })
}

// ---- The trigger ----

/** Components that would draw a control (or a frame) inside the trigger's own button. */
private val INTERACTIVE = setOf(
    "Button", "IconButton", "Link", "Pressable", "Checkbox", "Input", "TextArea", "Select", "Slider",
    "RadioGroup", "SegmentedControl", "DatePicker", "Form", "Timer", "Flashcard", "Carousel", "Popover",
)

/** A part of the trigger: values drawn as they are, or an IconButton's icon. */
internal sealed interface TriggerPart {
    @Immutable data class Values(val values: List<OpenUIValue>) : TriggerPart
    @Immutable data class Icon(val name: String) : TriggerPart
}

/**
 * The trigger's items as upstream's `plainTrigger` draws them: the trigger is a button already, so a
 * control in it shows what it says instead: a Link its text, an IconButton its icon, a Pressable its
 * contents, any other control its label, or nothing.
 */
internal fun plainTrigger(nodes: List<OIUNode>): List<TriggerPart> {
    val parts = ArrayList<TriggerPart>()
    val pending = ArrayList<OpenUIValue>()
    fun flush() { if (pending.isNotEmpty()) { parts.add(TriggerPart.Values(pending.toList())); pending.clear() } }
    fun walk(v: OpenUIValue, depth: Int) {
        if (depth > 64) return
        when {
            v is OpenUIArray -> v.items.forEach { walk(it, depth + 1) }
            v is OpenUIElement && v.typeName in INTERACTIVE -> when (v.typeName) {
                "Link" -> v.props["text"]?.stringOrNull()?.let { pending.add(OpenUIValue.of(it)) }
                "IconButton" -> v.props["icon"]?.stringOrNull()?.let { flush(); parts.add(TriggerPart.Icon(it)) }
                "Pressable" -> v.props["children"]?.let { walk(it, depth + 1) }
                else -> v.props["label"]?.stringOrNull()?.let { pending.add(OpenUIValue.of(it)) }
            }
            else -> pending.add(v)
        }
    }
    nodes.forEach { walk(it.value, 0) }
    flush()
    return parts
}

@Composable
private fun PopoverTrigger(trigger: OIUSlot) {
    when (trigger) {
        is OIUSlot.Text -> OIUInlineText(trigger.v, IntelligentUITheme.textStyle.copy(color = IntelligentUITheme.contentColor))
        // Keyed by the very values given: they must be drawn as given (see rememberOIUDraw).
        is OIUSlot.Nodes -> remember(OIUSameValues(trigger.v)) { plainTrigger(trigger.v) }.forEachIndexed { i, part -> when (part) {
            is TriggerPart.Values -> OIUPlace(i) { OIUNodes(part.values.map(OIUNode::Any)) }
            // Upstream's `Icon(name: its icon, size: "sm")`.
            is TriggerPart.Icon -> LucideIcon(part.name, 14.dp, IntelligentUITheme.contentColor)
        } }
    }
}

/**
 * The words the trigger shows, to tell an icon-only trigger (named "Show details") from one with text:
 * the text, and the scalars and text props (`text`, `label`, `title`, `children`) of its components.
 */
internal fun OIUSlot.words(): String = when (this) {
    is OIUSlot.Text -> v
    is OIUSlot.Nodes -> plainTrigger(v).filterIsInstance<TriggerPart.Values>().flatMap { it.values }.joinToString(" ") { words(it, 0) }.trim()
}

private fun words(v: OpenUIValue, depth: Int): String = when {
    depth > 64 -> ""
    v is OpenUIArray -> v.items.joinToString(" ") { words(it, depth + 1) }.trim()
    v is OpenUIElement -> listOf("text", "label", "title", "children").mapNotNull { v.props[it] }.joinToString(" ") { words(it, depth + 1) }.trim()
    v.stringOrNull() != null || v.numberOrNull() != null -> v.toJsString()
    else -> ""
}
