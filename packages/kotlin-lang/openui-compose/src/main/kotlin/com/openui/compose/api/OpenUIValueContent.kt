// Draw any value a component holds (README "Children and unions"): react-lang's renderNode.
package com.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.key
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import com.openui.compose.runtime.Node
import com.openui.compose.view.NodeHost
import com.openui.compose.view.shown
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement

/**
 * The style a string or number drawn by the renderer takes (an item of [OpenUIChildren], [OpenUIValueContent] of a
 * scalar), as text inherits CSS in react: a component library provides its body text style around the
 * children it draws. The renderer has no theme of its own.
 */
public val LocalOpenUITextStyle: ProvidableCompositionLocal<TextStyle> = staticCompositionLocalOf { TextStyle.Default }

/**
 * Draws any value a component holds, inside a component's body.
 *
 * - a component the model wrote (`Tag("Paid")`) is drawn as that component of the library, as a child:
 *   its own view and state, kept while the message streams;
 * - a string is drawn as body text; a number or boolean as its JavaScript `String(x)` ("3", "true");
 * - a list draws each item in order, by these same rules; a component listed twice (`[a, a]`) is two
 *   children, each with its own view and state (each keyed by position);
 * - null, a plain object and anything else draw nothing.
 *
 * Only components the parser made are drawn: an object shaped like one (a tool result
 * `{type: "element", ...}`) is data and draws nothing. A component the message no longer holds (past
 * a limit) draws nothing either.
 *
 * @param value the value to draw.
 * @param modifier the modifier applied around what is drawn.
 */
@Composable
public fun OpenUIValueContent(value: OpenUIValue, modifier: Modifier = Modifier) {
    val owner = LocalOpenUIOwner.current?.node
    val drawn = plan(value, owner)
    if (modifier == Modifier) Draw(drawn, owner) else Box(modifier) { Draw(drawn, owner) }
}

/** What [OpenUIValueContent] draws: a child's node, a list, or a scalar's text. */
private sealed interface Drawn
private class DrawnNode(val node: Node) : Drawn
private class DrawnList(val items: List<Drawn?>) : Drawn
private class DrawnText(val value: OpenUIValue) : Drawn

/**
 * [value] as [OpenUIValueContent] draws it. Each place of a repeated element (`[a, a]`) takes its own node, in
 * order (react: one RenderNode per index); at most the node budget of items is looked at.
 */
private fun plan(value: OpenUIValue, owner: Node?): Drawn? {
    val seen = java.util.IdentityHashMap<OpenUIElement, Int>()
    var budget = owner?.limits?.nodes ?: OpenUILimits.Default.nodes
    fun walk(v: OpenUIValue, depth: Int): Drawn? {
        if (--budget < 0) return null
        return when (v) {
            is OpenUIElement -> {
                val n = seen[v] ?: 0
                seen[v] = n + 1
                owner?.descendant(v, n)?.let(::DrawnNode)
            }
            is OpenUIArray -> if (depth >= OpenUILimits.NESTING_LIMIT) null else DrawnList(v.items.map { walk(it, depth + 1) })
            is ValueStr, is ValueNum, is ValueBool -> DrawnText(v)
            else -> null
        }
    }
    return walk(value, 0)
}

@Composable
private fun Draw(d: Drawn?, owner: Node?) {
    when (d) {
        is DrawnNode -> key(d.node.id) { NodeHost(d.node) }
        is DrawnList -> for (i in d.items.indices) key(i) { Draw(d.items[i], owner) }
        is DrawnText -> {
            val max = owner?.limits?.textCharacters ?: OpenUILimits.Default.textCharacters
            BasicText(shown(d.value.toJsString(max)), style = LocalOpenUITextStyle.current)
        }
        null -> Unit
    }
}
