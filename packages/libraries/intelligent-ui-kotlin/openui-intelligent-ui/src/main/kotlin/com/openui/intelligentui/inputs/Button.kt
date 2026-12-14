// Button: upstream's lib/Button over components/Button (react-components' Button with the kit's look,
// button.styles.ts): a pill at least 36dp tall (32 sm, 44 lg), label 14 at weight 560 (13 sm, 15 lg),
// an optional leading lucide glyph 7dp before it (14dp sm, else 16dp). Solid is ink (its tone with
// danger or success), outline a hairline border on the canvas, soft the surface fill, ghost bare with
// tighter padding. Hover is the 5% ink wash (soft and pressed: 8%), solid ink lightens to inkHover and
// a toned solid brightens; disabled fades to 40%. The look is a value ([OIUButtonLook]), so tests and
// other controls (Timer) can use it.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIActionPlan

public enum class OIUButtonVariant { solid, outline, soft, ghost }

public enum class OIUButtonColor { primary, danger, success }

public enum class OIUButtonSize { sm, md, lg }

/** icon is a lucide name. Without an action it sends its label to the assistant. */
@OpenUIName("Button")
@OpenUIComponent
@Composable
public fun OIUButton(
    label: String,
    modifier: Modifier = Modifier,
    action: OpenUIActionPlan? = null,
    variant: OIUButtonVariant? = null,
    color: OIUButtonColor? = null,
    size: OIUButtonSize? = null,
    icon: String? = null,
    disabled: Boolean? = null,
    block: Boolean? = null,
) {
    val run = rememberRunAction()
    OIUButtonView(
        label = label,
        look = OIUButtonLook(variant ?: OIUButtonVariant.solid, size ?: OIUButtonSize.md, color),
        onClick = { run(label, action, sendLabel = true) },
        modifier = modifier,
        icon = icon,
        block = block == true,
        enabled = oiuEnabled(disabled),
    )
}

/** Button's look for one variant, size and colour (button.styles.ts). */
@Immutable
internal data class OIUButtonLook(
    val variant: OIUButtonVariant = OIUButtonVariant.solid,
    val size: OIUButtonSize = OIUButtonSize.md,
    val color: OIUButtonColor? = null,
) {
    /** danger or success; primary, the default, is no tone. */
    private val tone: OIUButtonColor? get() = color?.takeIf { it != OIUButtonColor.primary }

    val minHeight: Dp get() = when (size) {
        OIUButtonSize.sm -> 32.dp
        OIUButtonSize.md -> 36.dp
        OIUButtonSize.lg -> 44.dp
    }

    val fontSize: Float get() = when (size) {
        OIUButtonSize.sm -> 13f
        OIUButtonSize.md -> 14f
        OIUButtonSize.lg -> 15f
    }

    /** Inline padding: the size's, except ghost's tighter 10. */
    val horizontalPadding: Dp get() = when {
        variant == OIUButtonVariant.ghost -> 10.dp
        size == OIUButtonSize.sm -> 12.dp
        size == OIUButtonSize.md -> 16.dp
        else -> 20.dp
    }

    val iconSize: Dp get() = if (size == OIUButtonSize.sm) 14.dp else 16.dp

    private fun toneColor(colors: IntelligentColors): Color? = when (tone) {
        OIUButtonColor.danger -> colors.danger
        OIUButtonColor.success -> colors.success
        else -> null
    }

    /** The label and glyph colour: on ink for solid (the canvas on a tone), else the tone or ink. */
    fun content(colors: IntelligentColors): Color = when {
        variant == OIUButtonVariant.solid -> if (tone == null) colors.onInk else colors.canvas
        else -> toneColor(colors) ?: colors.ink
    }

    /** The fill at rest, hovered or pressed; null for none. */
    fun fill(colors: IntelligentColors, press: OIUPressState): Color? {
        if (variant == OIUButtonVariant.solid) {
            val toned = toneColor(colors) ?: return if (press.pressed || press.hovered) colors.inkHover else colors.ink
            // A toned solid button brightens on hover (CSS `brightness(1.08)`).
            return if (press.hovered) toned.brightened(1.08f) else toned
        }
        // Soft's highlight is the pressed wash on hover too.
        if (press.pressed || (press.hovered && variant == OIUButtonVariant.soft)) return colors.pressed
        if (press.hovered) return colors.hover
        return when (variant) {
            OIUButtonVariant.outline -> colors.canvas
            OIUButtonVariant.soft -> colors.surface
            else -> null
        }
    }

    /** Only outline draws a border. */
    fun border(colors: IntelligentColors): Color? = if (variant == OIUButtonVariant.outline) colors.border else null

    companion object {
        val IconGap: Dp = 7.dp
        const val DISABLED_ALPHA: Float = 0.4f
    }
}

private fun Color.brightened(factor: Float): Color =
    Color((red * factor).coerceAtMost(1f), (green * factor).coerceAtMost(1f), (blue * factor).coerceAtMost(1f), alpha)

/**
 * A Button drawn: the pill, its optional leading glyph and its label, pressable with the focus ring.
 * [block] fills the column's width.
 */
@Composable
internal fun OIUButtonView(
    label: String,
    look: OIUButtonLook,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: String? = null,
    block: Boolean = false,
    enabled: Boolean = true,
) {
    val colors = IntelligentUITheme.colors
    val interaction = remember { MutableInteractionSource() }
    val press = interaction.oiuPressState()
    val content = look.content(colors)
    val fill = look.fill(colors, if (enabled) press else OIUPressState(pressed = false, hovered = false, focused = false))
    val border = look.border(colors)
    val shape = CircleShape
    Row(
        modifier
            .then(if (block) Modifier.fillMaxWidth() else Modifier)
            .alpha(if (enabled) 1f else OIUButtonLook.DISABLED_ALPHA)
            .heightIn(min = look.minHeight)
            .oiuPressable(
                onClick = onClick,
                enabled = enabled,
                shape = shape,
                interactionSource = interaction,
                indication = rememberOIUPressIndication(shape, wash = false),
            )
            .then(if (fill != null) Modifier.background(fill, shape) else Modifier)
            .then(if (border != null) Modifier.border(1.dp, border, shape) else Modifier)
            .padding(horizontal = look.horizontalPadding, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(OIUButtonLook.IconGap, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (!icon.isNullOrEmpty()) LucideIcon(icon, size = look.iconSize, tint = content)
        val fontSize = look.fontSize
        BasicText(
            label,
            style = IntelligentUITheme.typography.body.copy(
                color = content,
                fontSize = fontSize.sp,
                lineHeight = (fontSize * 1.2f).sp,
                fontWeight = FontWeight(560),
                letterSpacing = 0.sp,
                textAlign = TextAlign.Center,
            ),
        )
    }
}
