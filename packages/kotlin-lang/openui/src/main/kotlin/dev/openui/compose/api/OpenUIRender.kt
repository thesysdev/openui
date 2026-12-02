// Draw any value a component holds (README "Children and unions"): react-lang's renderNode.
package dev.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.key
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import dev.openui.compose.runtime.Node
import dev.openui.compose.view.NodeHost
import dev.openui.compose.view.shown

/**
 * The style a string or number drawn by the renderer takes (an item of [OpenUIChildren], [OpenUIRender] of a
 * scalar), as text inherits CSS in react: a component library provides its body text style around the
 * children it draws. The renderer has no theme of its own.
 */
public val LocalOpenUITextStyle: ProvidableCompositionLocal<TextStyle> = staticCompositionLocalOf { TextStyle.Default }

/**
 * Draws [value] as react-lang's `renderNode(value)` does, inside a component's body:
 *
 * - a component the model wrote (`Tag("Paid")`) is drawn as that component of the library, as a child:
 *   its own view and state, kept while the message streams;
 * - a string is drawn as body text; a number or boolean as its JavaScript `String(x)` ("3", "true");
 * - a list draws each item in order, by these same rules;
 * - null, a plain object and anything else draw nothing.
 *
 * Only components the parser made are drawn: an object shaped like one (a tool result
 * `{type: "element", ...}`) is data and draws nothing. A component the message no longer holds (past
 * a limit) draws nothing either.
 */
@Composable
public fun OpenUIRender(value: OpenUIValue, modifier: Modifier = Modifier) {
    if (modifier == Modifier) Draw(value, LocalOpenUIOwner.current?.node) else Box(modifier) { Draw(value, LocalOpenUIOwner.current?.node) }
}

@Composable
private fun Draw(value: OpenUIValue, owner: Node?) {
    when (value) {
        is OpenUIElement -> {
            val node = owner?.descendant(value) ?: return
            key(node.id) { NodeHost(node) }
        }
        is OpenUIArray -> for (i in 0 until value.size) key(i) { Draw(value[i], owner) }
        is ValueStr, is ValueNum, is ValueBool -> {
            val max = owner?.limits?.textCharacters ?: OpenUILimits.Default.textCharacters
            BasicText(shown(value.toJsString(max)), style = LocalOpenUITextStyle.current)
        }
        else -> Unit
    }
}
