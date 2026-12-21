// Card: upstream's lib/Card over components/Card. A bordered (outline) or filled (soft) panel whose
// blocks are spaced at the group size and whose type is card-sized (see CardText.kt).
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** A Card's look. */
public enum class OIUCardVariant { outline, soft }

/** Panel with a border; soft is a filled panel for summaries. */
@OpenUIName("Card")
@OpenUIComponent
@Composable
public fun OIUCard(
    children: List<OIUNode>,
    modifier: Modifier = Modifier,
    variant: OIUCardVariant? = null,
    gap: Double? = null,
    padding: Double? = null,
) {
    val theme = IntelligentUITheme.current
    val nested = LocalOIUInsideCard.current
    // Upstream's `@media (max-width: 640px)`: the window's width stands in for the viewport.
    val narrow = LocalWindowInfo.current.containerDpSize.width <= 640.dp
    val soft = variant == OIUCardVariant.soft
    val shape = RoundedCornerShape(if (nested) theme.radii.lg else theme.radii.xl)
    val inset = (space(padding) ?: if (nested || narrow) 16.dp else 20.dp) + 1.dp
    var m = modifier.fillMaxWidth().clip(shape).background(if (soft) theme.colors.surface else theme.colors.canvas, shape)
    // A soft card keeps its 1px border, transparent.
    if (!soft) m = m.border(1.dp, theme.colors.border, shape)
    m = m.padding(inset)
    CompositionLocalProvider(
        LocalOIUInsideCard provides true,
        // Plain text in a card: 14/1.55.
        LocalOIUTextStyle provides LocalOIUTextStyle.current.copy(fontSize = 14.sp, lineHeight = (14 * 1.55).sp),
    ) {
        OIUPanel(children, OIUPanelSpec(row = false, gap = space(gap), card = true), m)
    }
}
