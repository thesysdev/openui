// Box: upstream's lib/Box over components/Box. A column (spaced like an article without gap) or a
// row, with its own padding, background, radius, border and size.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** The direction of a Box. */
public enum class OIUDirection { row, col }

/** Flex container, a column by default. radius also clips the content. */
@OpenUIName("Box")
@OpenUIComponent
@Composable
public fun OIUBox(
    modifier: Modifier = Modifier,
    children: List<OIUNode>? = null,
    direction: OIUDirection? = null,
    gap: Double? = null,
    padding: Double? = null,
    background: OIUColor? = null,
    radius: OIURadius? = null,
    border: Boolean? = null,
    width: OIULength? = null,
    height: OIULength? = null,
    flex: Double? = null,
    align: OIUAlign? = null,
    justify: OIUJustify? = null,
    wrap: Boolean? = null,
) {
    val theme = IntelligentUITheme.current
    val shape = theme.shape(radius)
    val fill = theme.bg(background)
    val bordered = border == true
    var m = modifier.oiuFlexChild(boxFlex(flex, width)).oiuWidth(width).oiuHeight(height)
    // Only a radius clips (upstream's `overflow: clip` when radius is set).
    if (shape != null) m = m.clip(shape)
    if (fill != null) m = m.background(fill, shape ?: RectangleShape)
    if (bordered) m = m.border(1.dp, theme.colors.border, shape ?: RectangleShape)
    // border-box: the border sits inside the size, the padding inside the border.
    m = m.padding((space(padding) ?: 0.dp) + if (bordered) 1.dp else 0.dp)
    val spec = OIUPanelSpec(row = direction == OIUDirection.row, gap = space(gap), align = align, justify = justify, wrap = wrap == true)
    OIUOnBackground(background) { OIUPanel(children ?: emptyList(), spec, m) }
}

/**
 * How a Box takes part in its parent's layout: `flex: n 1 0%` grows it; without flex, a px width keeps
 * it from shrinking ("a Row with long text beside it must not squeeze it").
 */
internal fun boxFlex(flex: Double?, width: OIULength?): OIUFlexChild {
    val own = width.resolve().let { it != null && it != ResolvedLength.Auto }
    return when {
        flex != null && flex.isFinite() -> OIUFlexChild(grow = maxOf(0.0, flex).toFloat(), ownWidth = own)
        width is OIULength.Px && width.v.isFinite() -> OIUFlexChild(fixedWidth = true, ownWidth = true)
        else -> OIUFlexChild(ownWidth = own)
    }
}
