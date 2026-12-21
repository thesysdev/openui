package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.*
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.platform.LocalDensity
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIFormName
import com.openui.compose.OpenUIBinding
import com.openui.compose.rememberOpenUIField

/** Dropdown, for long option lists. */
@OpenUIName("Select")
@OpenUIComponent
@Composable
public fun OIUSelect(
    value: OpenUIBinding<String>,
    options: List<OIUOption>,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String? = null,
    rules: OIURules? = null,
) {
    val field = rememberOpenUIField(rememberOIUFieldName(label), value, rules)
    val items = remember(options) { options.map { it.item }.filter { it.value.isNotEmpty() } }
    var open by remember { mutableStateOf(false) }
    val prompt = placeholder ?: "Choose…"
    val shown = items.firstOrNull { it.value == field.value }?.label
    val triggerFocus = remember { FocusRequester() }
    val close = {
        open = false
        if (field.enabled) triggerFocus.requestFocus()
        Unit
    }
    LaunchedEffect(field.enabled) { if (!field.enabled) open = false }
    OIUField(label, required = rules?.required == true && LocalOpenUIFormName.current != null, error = field.error) {
        Box(modifier) {
            OIUInputPopupTrigger(
                modifier = Modifier.focusRequester(triggerFocus).onPreviewKeyEvent {
                    if (field.enabled && it.type == KeyEventType.KeyDown && (it.key == Key.DirectionDown || it.key == Key.DirectionUp)) {
                        open = true
                        true
                    } else false
                },
                text = shown ?: if (field.value.isEmpty()) prompt else "",
                label = label ?: prompt,
                placeholder = field.value.isEmpty(),
                open = open && field.enabled,
                enabled = field.enabled,
                invalid = field.error != null,
                onClick = { open = !open },
            )
            if (open && field.enabled) {
                OIUInputPopup(title = label ?: prompt, onDismiss = close) {
                    SelectMenu(items = items, value = field.value) {
                        field.value = it
                        close()
                    }
                }
            }
        }
    }
}

@Composable
private fun SelectMenu(items: List<OIUOptionItem>, value: String, pick: (String) -> Unit) {
    val theme = IntelligentUITheme.current
    val focus = remember(items) { List(items.size) { FocusRequester() } }
    val chosen = items.indexOfFirst { it.value == value }
    LaunchedEffect(focus) { focus.getOrNull(chosen.coerceAtLeast(0))?.requestFocus() }
    Column(
        Modifier.widthIn(min = 180.dp, max = 360.dp).heightIn(max = 320.dp)
            .verticalScroll(rememberScrollState()).selectableGroup(),
    ) {
        items.forEachIndexed { index, item ->
            val shape = RoundedCornerShape(theme.radii.sm)
            Row(
                Modifier.fillMaxWidth().focusRequester(focus[index]).onPreviewKeyEvent {
                    if (it.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                    val next = when (it.key) {
                        Key.DirectionDown -> (index + 1) % items.size
                        Key.DirectionUp -> (index + items.lastIndex) % items.size
                        Key.MoveHome -> 0
                        Key.MoveEnd -> items.lastIndex
                        else -> return@onPreviewKeyEvent false
                    }
                    focus[next].requestFocus()
                    true
                }.selectable(
                    selected = index == chosen,
                    interactionSource = null,
                    indication = rememberOIUPressIndication(shape),
                    role = Role.RadioButton,
                    onClick = { pick(item.value) },
                ).padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BasicText(item.label, Modifier.weight(1f), style = theme.typography.body.copy(color = theme.colors.ink),
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (index == chosen) LucideIcon("check", size = 16.dp, tint = theme.colors.ink)
            }
        }
    }
}

@Composable
internal fun OIUInputPopupTrigger(
    modifier: Modifier = Modifier,
    text: String,
    label: String,
    placeholder: Boolean,
    open: Boolean,
    enabled: Boolean,
    invalid: Boolean,
    onClick: () -> Unit,
) {
    val theme = IntelligentUITheme.current
    val colors = theme.colors
    val shape = RoundedCornerShape(theme.radii.md)
    val interaction = remember { MutableInteractionSource() }
    val press = interaction.oiuPressState()
    val ink = colors.ink
    Row(
        modifier
            .semantics {
                contentDescription = label
                val expansion = if (open) "Expanded" else "Collapsed"
                stateDescription = if (placeholder || text.isEmpty()) expansion else "$text, $expansion"
            }.oiuPressable(onClick, enabled = enabled, shape = shape, interactionSource = interaction)
            // The one field look (field.styles.ts): as an Input beside it, open or hovered a shade darker.
            .oiuFieldBox(OIUFieldBoxState(focused = press.focused || open, invalid = invalid, enabled = enabled, hovered = press.hovered, open = open)),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // react-components' disabled text is ink at 20%; a placeholder is ink at 60%.
        BasicText(
            text, Modifier.weight(1f),
            style = oiuFieldTextStyle().copy(color = when {
                !enabled -> ink.copy(alpha = ink.alpha * 0.2f)
                placeholder -> ink.copy(alpha = ink.alpha * 0.6f)
                else -> ink
            }),
            maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        LucideIcon("chevron-down", size = 16.dp, tint = if (enabled) colors.ink else colors.faint,
            modifier = Modifier.rotate(if (open) 180f else 0f))
    }
}

@Composable
internal fun OIUInputPopup(title: String, onDismiss: () -> Unit, content: @Composable () -> Unit) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.md)
    val gap = with(LocalDensity.current) { 4.dp.roundToPx() }
    val position = remember(gap) { InputPopupPosition(gap) }
    Popup(
        popupPositionProvider = position,
        onDismissRequest = onDismiss,
        properties = PopupProperties(focusable = true),
    ) {
        Box(
            Modifier.oiuShadow(theme.shadow, shape).background(theme.colors.canvas, shape)
                .border(1.dp, theme.colors.border, shape)
                .semantics { paneTitle = title }
                .onPreviewKeyEvent {
                    if (it.type != KeyEventType.KeyDown || it.key != Key.Escape) return@onPreviewKeyEvent false
                    onDismiss()
                    true
                }.padding(4.dp),
        ) { content() }
    }
}

private class InputPopupPosition(private val gap: Int) : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize,
    ): IntOffset {
        val x = if (layoutDirection == LayoutDirection.Ltr) anchorBounds.left
            else anchorBounds.right - popupContentSize.width
        val below = anchorBounds.bottom + gap
        val above = anchorBounds.top - gap - popupContentSize.height
        val maxY = (windowSize.height - popupContentSize.height).coerceAtLeast(0)
        val y = if (below <= maxY || above < 0) below else above
        return IntOffset(
            x.coerceIn(0, (windowSize.width - popupContentSize.width).coerceAtLeast(0)),
            y.coerceIn(0, maxY),
        )
    }
}
