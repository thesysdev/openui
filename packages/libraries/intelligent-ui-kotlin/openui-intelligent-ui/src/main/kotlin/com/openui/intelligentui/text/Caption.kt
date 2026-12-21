// Caption: upstream's lib/Caption over components/Caption: 12/1.6, muted unless coloured, with the
// inline marks.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Small secondary text. */
@OpenUIName("Caption")
@OpenUIComponent
@Composable
public fun OIUCaption(text: String, modifier: Modifier = Modifier, color: OIUColor? = null) {
    val theme = IntelligentUITheme.current
    val ink = theme.fg(color, IntelligentUITheme.contentColor) ?: theme.colors.muted
    // A card sizes its caption (card.styles.ts: the subtitle under an opening title).
    OIUInlineText(text, theme.typography.caption.copy(color = ink).withCardText(colored = color != null), modifier)
}
