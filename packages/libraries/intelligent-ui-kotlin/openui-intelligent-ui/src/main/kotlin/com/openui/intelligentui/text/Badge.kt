// Badge: upstream's lib/Badge over components/Badge (react-components' Tag in the kit's pill): 13/18
// at weight 560, 3 by 10 padding, at least 26 tall, in a tone's ink on its soft fill, with an optional
// leading 14dp Lucide glyph. Its label stays on one line.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Badge's tones. */
public enum class OIUBadgeColor { neutral, info, success, warning, danger, purple, pink }

/** Pill tag; icon is an optional leading lucide name. */
@OpenUIName("Badge")
@OpenUIComponent
@Composable
public fun OIUBadge(text: String, modifier: Modifier = Modifier, color: OIUBadgeColor? = null, icon: String? = null) {
    val (ink, fill) = badgeTone(color, IntelligentUITheme.colors)
    val theme = IntelligentUITheme.current
    val style = theme.typography.textSm.copy(
        color = ink,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        fontWeight = theme.typography.medium,
        letterSpacing = (-0.13).sp,
    )
    Row(
        modifier
            .background(fill, CircleShape)
            .defaultMinSize(minHeight = 26.dp)
            .padding(PaddingValues(horizontal = 10.dp, vertical = 3.dp)),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // An empty icon name draws none, as upstream's `icon ? <Glyph> : undefined`.
        if (!icon.isNullOrEmpty()) LucideIcon(icon, 14.dp, ink, Modifier.startMargin((-2).dp))
        BasicText(text, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** A tone's ink and fill (upstream's badge colour classes; neutral is ink on the neutral wash). */
internal fun badgeTone(color: OIUBadgeColor?, c: IntelligentColors): Pair<Color, Color> = when (color) {
    OIUBadgeColor.info -> c.info to c.infoSoft
    OIUBadgeColor.success -> c.badgeSuccess to c.badgeSuccessSoft
    OIUBadgeColor.warning -> c.badgeWarning to c.badgeWarningSoft
    OIUBadgeColor.danger -> c.badgeDanger to c.badgeDangerSoft
    OIUBadgeColor.purple -> c.badgePurple to c.badgePurpleSoft
    OIUBadgeColor.pink -> c.badgePink to c.badgePinkSoft
    OIUBadgeColor.neutral, null -> c.ink to c.badgeNeutralSoft
}

/** CSS `margin-inline-start`, which may be negative (Compose padding may not): pulls the element [margin] toward the start. */
private fun Modifier.startMargin(margin: Dp): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val m = margin.roundToPx()
    layout((placeable.width + m).coerceAtLeast(0), placeable.height) { placeable.placeRelative(m, 0) }
}
