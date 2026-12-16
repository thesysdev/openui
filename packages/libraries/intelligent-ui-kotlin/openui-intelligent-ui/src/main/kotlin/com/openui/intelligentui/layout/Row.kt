// Row: upstream's lib/Row over components/Row.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Horizontal layout; items are vertically centered. */
@OpenUIName("Row")
@OpenUIComponent
@Composable
public fun OIURow(
    children: List<OIUNode>,
    modifier: Modifier = Modifier,
    gap: Double? = null,
    align: OIUAlign? = null,
    justify: OIUJustify? = null,
    wrap: Boolean? = null,
) {
    OIUPanel(children, OIUPanelSpec(row = true, gap = space(gap), align = align, justify = justify, wrap = wrap == true), modifier)
}
