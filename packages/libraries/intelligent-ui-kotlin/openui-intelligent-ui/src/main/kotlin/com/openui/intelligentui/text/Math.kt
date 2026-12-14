// Math: upstream's lib/Math over components/Math. Upstream typesets the TeX with KaTeX; Compose has no
// standard TeX engine, so this draws the TeX source itself in the monospaced style at 1.12em (the size
// upstream gives a formula), in the inherited colour: inline, as one run of text in the line around it;
// as a block, centred when it fits and scrolled sideways when not, with 4dp above and below.
package com.openui.intelligentui

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/**
 * LaTeX formula, e.g. Math("E = mc^2"); inline true to sit in a Text list.
 *
 * Drawn as its TeX source in the code font (no TeX typesetting: Compose has none).
 */
@OpenUIName("Math")
@OpenUIComponent
@Composable
public fun OIUMath(tex: String, modifier: Modifier = Modifier, inline: Boolean? = null) {
    val style = mathStyle(inheritedTextStyle, IntelligentUITheme.typography.code)
    if (inline == true) {
        BasicText(tex, modifier, style)
    } else {
        OIUSourceView(tex, style, horizontal = 0.dp, vertical = 4.dp, centered = true, modifier = modifier)
    }
}

/** The formula's type: the code font at 1.12 times the [inherited] size, at the font's own line height, in the inherited colour. */
internal fun mathStyle(inherited: TextStyle, code: TextStyle): TextStyle =
    code.copy(color = inherited.color, fontSize = inherited.em * 1.12f, lineHeight = TextUnit.Unspecified)
