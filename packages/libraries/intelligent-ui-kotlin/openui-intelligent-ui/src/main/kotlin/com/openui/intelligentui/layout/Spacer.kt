// Spacer: upstream's lib/Spacer. Its parent Row gives it `flex: 1`.
package com.openui.intelligentui

import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

private val SpacerFlex = OIUFlexChild(grow = 1f)

/** Fills the free space in a Row. */
@OpenUIName("Spacer")
@OpenUIComponent
@Composable
public fun OIUSpacer(modifier: Modifier = Modifier) {
    // An empty view: nothing for accessibility to read, as upstream's aria-hidden.
    Spacer(modifier.oiuFlexChild(SpacerFlex))
}
