// Divider: upstream's lib/Divider, react-components' Separator.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** A thin horizontal rule between blocks. */
@OpenUIName("Divider")
@OpenUIComponent
@Composable
public fun OIUDivider(modifier: Modifier = Modifier) {
    // react-components' separator: the page's ink at 6%.
    val ink = IntelligentUITheme.colors.ink
    Box(modifier.fillMaxWidth().height(1.dp).background(ink.copy(alpha = ink.alpha * 0.06f)))
}
