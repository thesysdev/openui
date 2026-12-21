// IconButton: upstream's lib/IconButton over components/IconButton (iconButton.styles.ts): a 32dp
// circle with a 16dp lucide glyph. Outline has a hairline border, ghost is muted and bare, solid is
// ink (inkHover on hover). Hover and press are the 5% ink wash. Unlike Button it does not fade while
// disabled (streaming): react-components' IconButton turns outline and ghost glyphs to ink at 20%,
// gives ghost a 6% border, and leaves solid as it is.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIActionPlan

public enum class OIUIconButtonVariant { outline, ghost, solid }

/** Round icon-only button; label is read aloud. Needs an action. */
@OpenUIName("IconButton")
@OpenUIComponent
@Composable
public fun OIUIconButton(
    icon: String,
    modifier: Modifier = Modifier,
    action: OpenUIActionPlan? = null,
    label: String? = null,
    variant: OIUIconButtonVariant? = null,
) {
    val run = rememberRunAction()
    // What it is read as and sends: its label, else its icon's name.
    val spoken = label?.takeIf { it.isNotEmpty() } ?: icon
    val look = OIUIconButtonLook(variant ?: OIUIconButtonVariant.outline)
    val enabled = oiuEnabled()
    val colors = IntelligentUITheme.colors
    val interaction = remember { MutableInteractionSource() }
    val press = interaction.oiuPressState()
    val fill = look.fill(colors, enabled && press.hovered, enabled && press.pressed)
    val border = look.border(colors, enabled)
    Box(
        modifier
            .size(OIUIconButtonLook.Side)
            // Needs an action: without one a press does nothing (`sendLabel` false).
            .oiuPressable(
                onClick = { run(spoken, action, sendLabel = false) },
                enabled = enabled,
                shape = CircleShape,
                interactionSource = interaction,
                indication = rememberOIUPressIndication(CircleShape, wash = false),
            )
            .semantics { contentDescription = spoken }
            .then(if (fill != null) Modifier.background(fill, CircleShape) else Modifier)
            .then(if (border != null) Modifier.border(1.dp, border, CircleShape) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        LucideIcon(icon, size = OIUIconButtonLook.Glyph, tint = look.glyph(colors, enabled))
    }
}

/** IconButton's look for one variant (iconButton.styles.ts over react-components' IconButton). */
@Immutable
internal data class OIUIconButtonLook(val variant: OIUIconButtonVariant = OIUIconButtonVariant.outline) {
    fun glyph(colors: IntelligentColors, enabled: Boolean = true): Color = when {
        variant == OIUIconButtonVariant.solid -> colors.onInk
        !enabled -> colors.ink.copy(alpha = colors.ink.alpha * 0.2f)
        variant == OIUIconButtonVariant.ghost -> colors.muted
        else -> colors.ink
    }

    fun fill(colors: IntelligentColors, hovered: Boolean, pressed: Boolean): Color? = when {
        variant == OIUIconButtonVariant.solid -> if (hovered && !pressed) colors.inkHover else colors.ink
        hovered || pressed -> colors.hover
        else -> null
    }

    fun border(colors: IntelligentColors, enabled: Boolean = true): Color? = when (variant) {
        OIUIconButtonVariant.outline -> colors.border
        OIUIconButtonVariant.ghost -> if (enabled) null else colors.ink.copy(alpha = colors.ink.alpha * 0.06f)
        OIUIconButtonVariant.solid -> colors.ink
    }

    companion object {
        val Side: Dp = 32.dp
        val Glyph: Dp = 16.dp
    }
}
