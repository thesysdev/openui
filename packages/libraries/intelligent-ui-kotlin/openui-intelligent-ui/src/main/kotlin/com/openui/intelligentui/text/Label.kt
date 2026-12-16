// Label: upstream's lib/Label over react-components' Label: 16/1.5 at weight 440 in ink, its text
// verbatim (upstream draws it without the inline marks).
package com.openui.intelligentui

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Field or group label. */
@OpenUIName("Label")
@OpenUIComponent
@Composable
public fun OIULabel(text: String, modifier: Modifier = Modifier) {
    val theme = IntelligentUITheme.current
    BasicText(text, modifier, theme.typography.label.copy(color = theme.colors.ink))
}
