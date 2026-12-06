package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

public enum class OIUIconSize { sm, md, lg, xl }

internal fun iconSide(size: OIUIconSize?): Dp = when (size) {
    OIUIconSize.sm -> 14.dp
    OIUIconSize.md, null -> 18.dp
    OIUIconSize.lg -> 24.dp
    OIUIconSize.xl -> 32.dp
}

/** Lucide icon by name, e.g. "map-pin". */
@OpenUIName("Icon")
@OpenUIComponent
@Composable
public fun OIUIcon(
    name: String,
    modifier: Modifier = Modifier,
    size: OIUIconSize? = null,
    color: OIUColor? = null,
) {
    val inherited = IntelligentUITheme.contentColor
    LucideIcon(name, iconSide(size), IntelligentUITheme.current.fg(color, inherited) ?: inherited, modifier)
}
