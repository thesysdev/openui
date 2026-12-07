// The type the text components share: the style a paragraph inherits (CSS `font` and `color` on a
// parent), and a CSS unitless line height on it.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.isSpecified
import androidx.compose.ui.unit.sp

/**
 * The text style children inherit here (CSS `font` on a parent): the theme, a Card, a content colour,
 * a column's alignment and a Text paragraph set it, and plain string children draw in it. The
 * library's own, not the runtime's static `LocalOpenUITextStyle`: a change of a static local redraws
 * everything below it, which the runtime's streaming bug turns into lost children (see rememberOIUDraw).
 */
internal val LocalOIUTextStyle = compositionLocalOf { TextStyle.Default }

/**
 * The text style here as CSS inherits it: [LocalOIUTextStyle], on the body style when nothing set a
 * size, in the inherited content colour.
 */
internal val inheritedTextStyle: TextStyle
    @Composable @ReadOnlyComposable get() {
        val inherited = LocalOIUTextStyle.current
        val base = if (inherited.fontSize.isSpecified) inherited else IntelligentUITheme.typography.body.merge(inherited)
        return base.copy(color = IntelligentUITheme.contentColor)
    }

/** The inherited font size (CSS `1em`), 16sp when nothing set one. */
internal val TextStyle.em: TextUnit get() = if (fontSize.isSpecified) fontSize else 16.sp

/** This style at a CSS unitless line height (`line-height: 1.6`): [factor] times the font size. */
internal fun TextStyle.lineHeightFactor(factor: Float): TextStyle = copy(lineHeight = em * factor)

/**
 * A rich List row (one with a description or children) gives every list title below it medium weight,
 * however deep (upstream's `--_openui-intelligent-list-title-weight`).
 */
internal val LocalOIURichListTitle = compositionLocalOf { false }
