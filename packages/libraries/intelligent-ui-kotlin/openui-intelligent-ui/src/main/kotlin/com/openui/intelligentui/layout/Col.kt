// Col: upstream's lib/Col over components/Col.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIStatementId

/** Vertical layout. Without gap it spaces blocks like an article. */
@OpenUIName("Col")
@OpenUIComponent
@Composable
public fun OIUCol(children: List<OIUNode>, modifier: Modifier = Modifier, gap: Double? = null, align: OIUAlign? = null) {
    val col = @Composable { OIUPanel(children, OIUPanelSpec(row = false, gap = space(gap), align = align), modifier) }
    // A response's root brings the library's theme when none is above it (upstream's RootTheme); only
    // the root, as upstream.
    if (LocalOpenUIStatementId.current == "root") OIURootTheme(col) else col()
}
