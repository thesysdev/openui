// The one look every field control takes from react-components' large Input (upstream's
// components/Field/field.styles.ts): 40dp tall, 7 by 12 padding, the md radius, a 2% ink fill and a
// 12% ink border; on focus a 30% border and a 6% ring, on error the danger border and an 8% ring;
// disabled, a 6% border on a 4% fill. Input and TextArea draw it around a BasicTextField; a control
// with its own trigger (Select, DatePicker) can take the box alone with [oiuFieldBox].
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** What a field box shows: focus, error, a hovered or open trigger, or disabled. */
@Immutable
internal data class OIUFieldBoxState(
    val focused: Boolean = false,
    val invalid: Boolean = false,
    val enabled: Boolean = true,
    val hovered: Boolean = false,
    val open: Boolean = false,
)

/** The field box's measures. */
internal object OIUFieldBoxDefaults {
    val Height: Dp = 40.dp
    val HorizontalPadding: Dp = 12.dp
    val VerticalPadding: Dp = 7.dp

    /** react-components' body text: 16 at weight 440, 24 line height. */
    val LineHeight: Float = 24f

    /** The width of a one-line field in a container that does not stretch it (a browser's default text input). */
    val Width: Dp = 192.dp
}

/** The text a field shows: 16/24 at weight 440 (react-components' input font). */
@Composable
internal fun oiuFieldTextStyle(): TextStyle =
    IntelligentUITheme.typography.body.copy(fontSize = 16.sp, lineHeight = OIUFieldBoxDefaults.LineHeight.sp, fontWeight = FontWeight(440), letterSpacing = (-0.16).sp)

/**
 * Draws the field look around this element: fill, border and the focus or error ring, in the md
 * radius, then the field's padding. [height] is the box's least height (40dp for a one-line control):
 * the box grows with its text when the system font size is large. Null lets the content decide.
 */
@Composable
internal fun Modifier.oiuFieldBox(state: OIUFieldBoxState, height: Dp? = OIUFieldBoxDefaults.Height): Modifier {
    val theme = IntelligentUITheme.current
    val ink = theme.colors.ink
    fun ink(fraction: Float) = ink.copy(alpha = ink.alpha * fraction)
    val radius = theme.radii.md
    val shape = RoundedCornerShape(radius)
    val border = when {
        !state.enabled -> ink(0.06f)
        state.invalid -> theme.colors.danger
        state.focused -> ink(0.30f)
        else -> ink(0.12f)
    }
    val fill = when {
        !state.enabled -> ink(0.04f)
        state.hovered || state.open -> ink(0.04f)
        else -> ink(0.02f)
    }
    val ring: Color? = when {
        !state.enabled -> null
        state.invalid -> theme.colors.danger.copy(alpha = theme.colors.danger.alpha * 0.08f)
        state.focused -> ink(0.06f)
        else -> null
    }
    return this
        .fillMaxWidth()
        .then(if (height != null) Modifier.heightIn(min = height) else Modifier)
        .drawBehind {
            // A 2.5dp ring just outside the border (CSS box-shadow 0 0 0 2.5px), drawn outside the bounds.
            if (ring != null) {
                val w = 2.5.dp.toPx()
                val r = radius.toPx() + w / 2
                drawRoundRect(ring, Offset(-w / 2, -w / 2), Size(size.width + w, size.height + w), CornerRadius(r), style = Stroke(w))
            }
        }
        .background(fill, shape)
        .border(1.dp, border, shape)
        .padding(horizontal = OIUFieldBoxDefaults.HorizontalPadding, vertical = OIUFieldBoxDefaults.VerticalPadding)
}

/**
 * A text field in the field look (Input, TextArea): one line 40dp tall, or [lines] lines that scroll
 * inside a box of that height. Shows [placeholder] while empty. [onFocusChanged] gets every focus
 * event (the runtime's field validates on blur). Read aloud as [label], else the placeholder
 * (upstream's `aria-label={label ? undefined : placeholder}` beside a visible label), and as invalid
 * with [error].
 */
@Composable
internal fun OIUTextFieldBox(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    label: String? = null,
    enabled: Boolean = true,
    error: String? = null,
    lines: Int? = null,
    numeric: Boolean = false,
    onFocusChanged: (Boolean) -> Unit = {},
) {
    val theme = IntelligentUITheme.current
    val ink = theme.colors.ink
    val interaction = remember { MutableInteractionSource() }
    val focused = interaction.oiuPressState().focused
    val hovered = interaction.collectIsHoveredAsState().value
    // react-components' disabled text is ink at 20%; a placeholder is ink at 60%.
    val style = oiuFieldTextStyle().copy(color = if (enabled) ink else ink.copy(alpha = ink.alpha * 0.2f))
    val state = OIUFieldBoxState(focused = focused && enabled, invalid = error != null, enabled = enabled, hovered = hovered)
    val height = lines?.let { (it * OIUFieldBoxDefaults.LineHeight).dp + OIUFieldBoxDefaults.VerticalPadding * 2 + 2.dp }
        ?: OIUFieldBoxDefaults.Height
    val spoken = label?.takeIf { it.isNotEmpty() } ?: placeholder?.takeIf { it.isNotEmpty() }
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier
            .heightIn(min = height)
            .hoverable(interaction, enabled)
            .onFocusChanged { onFocusChanged(it.isFocused) }
            .semantics {
                if (spoken != null) contentDescription = spoken
                if (error != null) error(error)
            },
        enabled = enabled,
        textStyle = style,
        keyboardOptions = if (numeric) KeyboardOptions(keyboardType = KeyboardType.Decimal) else KeyboardOptions.Default,
        singleLine = lines == null,
        minLines = lines ?: 1,
        maxLines = lines ?: 1,
        interactionSource = interaction,
        cursorBrush = SolidColor(ink),
        decorationBox = { inner ->
            Box(Modifier.oiuFieldBox(state, height), contentAlignment = if (lines == null) Alignment.CenterStart else Alignment.TopStart) {
                if (value.isEmpty() && !placeholder.isNullOrEmpty()) {
                    BasicText(placeholder, style = style.copy(color = ink.copy(alpha = ink.alpha * 0.6f)), maxLines = lines ?: 1)
                }
                inner()
            }
        },
    )
}
