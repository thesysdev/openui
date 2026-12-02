package dev.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.roundToIntRect
import dev.openui.compose.runtime.Node

/**
 * Layout inspection, harness only (off by default, no cost when off; not public API). Provide `true` around
 * the view and the renderer marks, in the semantics tree, every component's view with
 * [OpenUISemantics.LayoutNode] (the instance's [OpenUINodeInfo.id]) and [OpenUISemantics.LayoutItems]
 * (the boxes its child components were placed at, in order). A library marks the parts a layout test
 * measures with [openUILayoutPart]: a table's header cells `col<i>` and its visible scroll buttons
 * `affordance`; a bar chart's categories `cat<i>`; a chart's legend entries `legend<i>`. Read bounds
 * with the semantics node's `positionInRoot` / `size` (unclipped) and `boundsInRoot` (clipped by
 * scroll containers) after layout.
 */
@OpenUIInternalApi
public val LocalOpenUILayoutInspection: ProvidableCompositionLocal<Boolean> = staticCompositionLocalOf { false }

/** Where a component's child components were placed at its last layout, in its own coordinates, in child order. Harness only (OpenUI's own render and layout tests): not public API. */
@OpenUIInternalApi
public class OpenUILayoutItems internal constructor() {
    /** One box per placed child component (left, top, right, bottom in px). */
    public var boxes: List<IntRect> = emptyList()
        internal set

    internal var self: LayoutCoordinates? = null
    internal val children = LinkedHashMap<Long, LayoutCoordinates>()

    internal fun update() {
        val parent = self?.takeIf { it.isAttached } ?: return
        boxes = children.values.filter { it.isAttached }.map { parent.localBoundingBoxOf(it, clipBounds = false).roundToIntRect() }
    }
}

/** The inspected component view around the one being drawn: its child components report their placement to it. */
private val LocalInspectedParent = staticCompositionLocalOf<OpenUILayoutItems?> { null }

/**
 * Draws [content] (one component's view); with [LocalOpenUILayoutInspection] on, inside a layout that
 * takes its child's size and carries the instance's [OpenUISemantics.LayoutNode] and
 * [OpenUISemantics.LayoutItems], and reports its placement to the component around it.
 */
@Composable
internal fun InspectedNode(node: Node, content: @Composable () -> Unit) {
    if (!LocalOpenUILayoutInspection.current) { content(); return }
    val items = remember(node) { OpenUILayoutItems() }
    val parent = LocalInspectedParent.current
    if (parent != null) DisposableEffect(parent, node) { onDispose { parent.children.remove(node.id); parent.update() } }
    Layout(
        content = { CompositionLocalProvider(LocalInspectedParent provides items, content = content) },
        modifier = Modifier
            .semantics {
                this[OpenUISemantics.LayoutNode] = node.id
                this[OpenUISemantics.LayoutItems] = items
            }
            .onPlaced { c ->
                items.self = c
                items.update()
                if (parent != null) { parent.children[node.id] = c; parent.update() }
            },
    ) { measurables, constraints ->
        val placeables = measurables.map { it.measure(constraints) }
        val w = placeables.maxOfOrNull { it.width } ?: constraints.minWidth
        val h = placeables.maxOfOrNull { it.height } ?: constraints.minHeight
        layout(w.coerceIn(constraints.minWidth, constraints.maxWidth), h.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            for (p in placeables) p.place(0, 0)
        }
    }
}

/**
 * For component libraries: marks a part of a component (a table header cell `col<i>`, a scroll
 * button `affordance`, a chart category `cat<i>`, a legend entry `legend<i>`) with
 * [OpenUISemantics.LayoutPart] = [name] when [LocalOpenUILayoutInspection] is on; [Modifier]
 * (no cost) otherwise.
 */
@OpenUIInternalApi
@Composable
public fun openUILayoutPart(name: String): Modifier =
    if (!LocalOpenUILayoutInspection.current) Modifier else Modifier.semantics { this[OpenUISemantics.LayoutPart] = name }

/**
 * The label the enclosing form control shows for its input (react-ui FormControl's label). A
 * component library's FormControl provides it around its input slot, for its inputs' accessibility names.
 */
public val LocalOpenUIFieldLabel: ProvidableCompositionLocal<String?> = staticCompositionLocalOf { null }
