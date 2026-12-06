// Card-sized type (upstream's card.styles.ts and flow.styles.ts `cardSizedType`): a Card, and a
// column spaced like an article in a Grid cell or Carousel item, resize the text of their direct
// children. CSS reaches into the model's children with selectors; here the container works out the
// size for each child and hands it down in [LocalOIUCardText], which the text components read.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp

/** The size a container gives one child's text: font size, line height, and for some a weight, tracking or the muted colour. */
@Immutable
internal data class OIUCardText(
    val fontSize: TextUnit,
    val lineHeight: TextUnit,
    val weight: FontWeight? = null,
    val letterSpacing: TextUnit? = null,
    /** A subtitle under the card's title: drawn muted. */
    val muted: Boolean = false,
) {
    internal companion object {
        /** A small or medium title opening a card: the card title, 14/20 medium. */
        val Opener = OIUCardText(14.sp, 20.sp, FontWeight(560))
        /** The text or caption right under it: 13/18 muted. */
        val Subtitle = OIUCardText(13.sp, 18.sp, muted = true)
        /** Body text (Text at its default or md size): 15/22. */
        val Body = OIUCardText(15.sp, 22.sp)
        /** A large title (lg to 3xl): card-sized 18/24. */
        val LargeTitle = OIUCardText(18.sp, 24.sp, FontWeight(640), (-0.3).sp)
    }
}

/**
 * The card-sized type of the child being drawn, or null outside a card. Title, Text and Caption apply it
 * to their own style with [withCardText].
 */
internal val LocalOIUCardText = compositionLocalOf<OIUCardText?> { null }

/**
 * [this] style resized as the enclosing card asks ([LocalOIUCardText]); unchanged outside a card. A
 * [colored] component keeps its colour: upstream sets a component's colour inline, which beats the
 * card's muted subtitle rule.
 */
@Composable
@ReadOnlyComposable
internal fun TextStyle.withCardText(colored: Boolean = false): TextStyle {
    val t = LocalOIUCardText.current
    val muted = IntelligentUITheme.colors.muted
    return if (t == null) this else copy(
        fontSize = t.fontSize,
        lineHeight = t.lineHeight,
        fontWeight = t.weight ?: fontWeight,
        letterSpacing = t.letterSpacing ?: letterSpacing,
        color = if (t.muted && !colored) muted else color,
    )
}

/**
 * The card-sized type of a child of component [type] with a `size` prop of [size], as upstream's
 * selectors pick it: [opener] is a small title that opens the card (or its first row), [subtitle] the
 * text or caption right after it, [direct] whether the container sizes its children's type at all (a
 * Card, or a flow column in a grid cell or carousel item).
 */
internal fun cardText(type: String?, size: String?, direct: Boolean, opener: Boolean, subtitle: Boolean): OIUCardText? {
    val smallTitle = size == null || size == "sm" || size == "md"
    return when {
        opener -> OIUCardText.Opener
        direct && type == "Text" && (size == null || size == "md") -> if (subtitle) OIUCardText.Body.copy(muted = true) else OIUCardText.Body
        subtitle -> OIUCardText.Subtitle
        direct && type == "Title" && !smallTitle -> OIUCardText.LargeTitle
        else -> null
    }
}
