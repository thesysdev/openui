// Drawing children and slots (upstream's `renderNode(props.children)` and `renderSlot`), and looking at
// a child without drawing it, all on the runtime's public OpenUIValueContent.
package com.openui.intelligentui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import com.openui.compose.LocalOpenUITextStyle
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.compose.OpenUIValueContent
import com.openui.lang.OpenUIValue

/**
 * Where the component being drawn sits in its message: the index of each child on the way down from
 * the root ("0-2-1"), empty at the root. It depends only on the message's text, so it is the same
 * after a rotation, a restored process, a cold start from saved state and a message streamed again;
 * the runtime's own node ids and Compose's position hashes are not (a streamed message and the same
 * message parsed whole number their nodes differently). A component with no statement name and no
 * label keeps its state under it (see `rememberOIUFieldName` and `OIUForm`).
 *
 * Every place the library draws children extends it ([OIUPlace]). A component of an app's own that
 * draws its children with the runtime's `OpenUIValueContent` does not, so two unnamed Forms directly in
 * two of its slots share a place: name one of them (`f = Form(...)`).
 */
internal val LocalOIUPlace = compositionLocalOf { "" }

/** Draws [content] one step further down the message: child [part] of the component being drawn. */
@Composable
internal fun OIUPlace(part: Any, content: @Composable () -> Unit) {
    val parent = LocalOIUPlace.current
    CompositionLocalProvider(LocalOIUPlace provides if (parent.isEmpty()) part.toString() else "$parent-$part", content = content)
}

/** The value the model wrote for this node: a component, a scalar, a nested list, or null. */
internal val OIUNode.value: OpenUIValue get() = when (this) { is OIUNode.Any -> v }

/** The component's name ("Title", "Row", ...) when this node is one component; null for text, a list or null. */
internal val OIUNode.typeName: String? get() = (value as? OpenUIElement)?.typeName

/**
 * True when this node draws nothing: null, a plain object, or a list of only such values (react's
 * `renderNode` skips them). A component counts as drawing something even if it later draws nothing itself.
 */
internal val OIUNode.drawsNothing: Boolean get() = drawsNothing(value, 0)

private fun drawsNothing(v: OpenUIValue, depth: Int): Boolean = when {
    v is OpenUIElement -> false
    v is OpenUIArray -> depth > 64 || v.items.all { drawsNothing(it, depth + 1) }
    else -> v.stringOrNull() == null && v.numberOrNull() == null && v.boolOrNull() == null
}

/**
 * The items a layout places one by one: nested lists (from `@Each` or `[a, [b, c]]`) flattened in
 * order, and nodes that draw nothing left out. Use it to count children or wrap each in a cell; draw a
 * whole list with [OIUNodes] when no per-item wrapper is needed.
 */
internal fun List<OIUNode>.flattened(): List<OIUNode> {
    val out = ArrayList<OIUNode>(size)
    fun add(v: OpenUIValue, depth: Int) {
        if (v is OpenUIArray) { if (depth < 64) v.items.forEach { add(it, depth + 1) } }
        else if (!drawsNothing(v, 0)) out.add(OIUNode.Any(v))
    }
    forEach { add(it.value, 0) }
    return out
}

/**
 * Draws [nodes] in order, as react's `renderNode(children)`: components as the library's views,
 * strings and numbers as text in the inherited style ([inheritedTextStyle]), nested lists item by
 * item, null and objects as nothing. Each item is its own child of the enclosing layout (Row, Column,
 * FlowRow), so a layout's arrangement and spacing apply between items.
 *
 * A statement listed twice (`[a, a]`) must be drawn by one render call, which tells its places apart;
 * then the strings among them are drawn by the runtime, in the inherited style.
 */
@Composable
internal fun OIUNodes(nodes: List<OIUNode>) {
    val items = nodes.flattened()
    if (items.hasRepeatedElement()) {
        val draw = rememberOIUDraw(nodes) { OpenUIValueContent(OpenUIArray(nodes.map { it.value })) }
        CompositionLocalProvider(LocalOpenUITextStyle provides inheritedTextStyle, content = draw)
    } else {
        items.forEachIndexed { i, item -> key(i) { OIUPlace(i) { OIUNodeItem(item) } } }
    }
}

/**
 * Draws one node, with [modifier] around it (a Box only when a modifier is given), for a layout that
 * wraps each item (a grid cell, a carousel page): a component by its view, a string or number as text
 * in the inherited style, a nested list as [OIUNodes]. Draw a whole list with [OIUNodes]: a statement
 * listed twice in one list and drawn item by item draws the same view twice (the runtime's public API
 * matches a repeated component by its place in one render call only).
 */
@Composable
internal fun OIUNodeItem(node: OIUNode, modifier: Modifier = Modifier) {
    when (val v = node.value) {
        is OpenUIElement -> {
            val draw = rememberOIUDraw(listOf(node)) { OpenUIValueContent(v) }
            if (modifier == Modifier) draw() else Box(modifier) { draw() }
        }
        is OpenUIArray -> if (modifier == Modifier) OIUNodes(listOf(node)) else Box(modifier) { OIUNodes(listOf(node)) }
        // react's renderNode: a string, number or boolean as JavaScript's String(x) (a tab as a space, as
        // the runtime draws it); null and objects as nothing.
        else -> if (!node.drawsNothing) BasicText(v.toJsString().replace('\t', ' '), modifier, inheritedTextStyle)
    }
}

/** True when one component value is listed twice (`[a, a]`): only one render call draws both. */
internal fun List<OIUNode>.hasRepeatedElement(): Boolean {
    val seen = java.util.IdentityHashMap<OpenUIElement, Unit>()
    return any { n -> (n.value as? OpenUIElement)?.let { seen.put(it, Unit) != null } ?: false }
}

/**
 * [draw], remembered while [nodes] hold the very same values, so calling it again skips: the render
 * call inside runs again only when it is given other values.
 *
 * Why: the runtime finds a child's view by the identity of the component value (`OpenUIValueContent`), and
 * a component's typed props can hold an older, equal value of a child after the message is parsed
 * again (streaming re-creates the values of the statement being written) when nothing that component
 * shows changed. A render call made with that older value finds no view and draws nothing. A
 * component that recomposes for its own reasons (a press, an open panel, a dynamic local) is called
 * with the values it was last drawn with, so the call skips and keeps its views; one that recomposes
 * because its props changed holds fresh values and draws them. Only a static composition local
 * changing above forces a skipped call to run again, so the library's own locals are dynamic
 * (`compositionLocalOf`), its text style included ([LocalOIUTextStyle]), and it draws plain strings
 * itself rather than through the runtime's static `LocalOpenUITextStyle`. The runtime bug is
 * described in StreamingTest.
 */
@Composable
internal fun rememberOIUDraw(nodes: List<OIUNode>, draw: @Composable () -> Unit): @Composable () -> Unit =
    remember(OIUSameValues(nodes)) { draw }

/** Equal to another holding the very same values, by identity (equal values made by another parse are not the same). */
internal class OIUSameValues(nodes: List<OIUNode>) {
    private val values: List<OpenUIValue> = nodes.map { it.value }

    override fun equals(other: Any?): Boolean =
        other is OIUSameValues && other.values.size == values.size && values.indices.all { other.values[it] === values[it] }

    override fun hashCode(): Int = values.fold(1) { h, v -> h * 31 + System.identityHashCode(v) }
}

/** A remember key equal only to one holding the very same object (see [rememberOIUDraw]): for a component's typed props that hold children. */
internal class OIUIdentity(private val v: Any?) {
    override fun equals(other: Any?): Boolean = other is OIUIdentity && other.v === v
    override fun hashCode(): Int = System.identityHashCode(v)
}

/**
 * Draws a slot (`string | Node[]`, upstream's `renderSlot`): text as inline text in [style], nodes as
 * [OIUNodes]. Text goes through [OIUInlineText], the one place inline markdown is drawn.
 */
@Composable
internal fun OIUSlotContent(slot: OIUSlot, modifier: Modifier = Modifier, style: TextStyle = IntelligentUITheme.textStyle) {
    when (slot) {
        is OIUSlot.Text -> OIUInlineText(slot.v, style, modifier)
        is OIUSlot.Nodes -> OIUNodes(slot.v)
    }
}
