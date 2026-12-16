// Title: upstream's lib/Title over components/Title. A heading (weight 640, tabular figures) at one of
// six sizes, in ink unless coloured; its text takes the inline marks.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Title's sizes. */
public enum class OIUTitleSize { sm, md, lg, xl, @OpenUIName("2xl") xl2, @OpenUIName("3xl") xl3 }

/** Heading; md for a card title, lg for a section, 2xl for a big number. */
@OpenUIName("Title")
@OpenUIComponent
@Composable
public fun OIUTitle(text: String, modifier: Modifier = Modifier, size: OIUTitleSize? = null, color: OIUColor? = null) {
    val theme = IntelligentUITheme.current
    val style = when (size) {
        OIUTitleSize.sm -> theme.typography.titleSm
        OIUTitleSize.lg -> theme.typography.titleLg
        OIUTitleSize.xl -> theme.typography.titleXl
        OIUTitleSize.xl2 -> theme.typography.title2xl
        OIUTitleSize.xl3 -> theme.typography.title3xl
        OIUTitleSize.md, null -> theme.typography.titleMd
    }
    // Upstream's root sets `color: ink`; only `currentColor` reads the inherited colour. Compose has
    // no heading levels: every size is a heading.
    val ink = theme.fg(color, IntelligentUITheme.contentColor) ?: theme.colors.ink
    // A card sizes its title (card.styles.ts: the opening title, card-sized large titles).
    OIUInlineText(text, style.copy(color = ink).withCardText(colored = color != null), modifier.semantics { heading() })
}
