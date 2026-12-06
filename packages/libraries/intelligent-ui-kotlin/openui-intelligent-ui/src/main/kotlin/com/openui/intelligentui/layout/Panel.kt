// The flex container Col, Row, Box and Card share (upstream's components/{Col,Row,Box,Card} over
// shared/flow.styles.ts): a column or a row of the model's children, with upstream's spacing system
// (blocks spaced like an article when a column has no gap) and the per-child rules its CSS selectors
// apply (a Spacer fills a Row, a Badge or Button keeps its own width in a column, ...).
//
// Each child is drawn in its own slot of one multi-content Layout, so the layout knows which
// component each placed view belongs to. Children never get intrinsic measurements asked of them:
// some (lazy lists, BoxWithConstraints) do not support them.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.MultiContentMeasurePolicy
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// ---- What a container tells its children ----

/** True inside a column that spaces its blocks like an article: a nested one spaces them at the group size. */
internal val LocalOIUInsideFlow = compositionLocalOf { false }

/** True inside a Card: a nested Card is smaller (lg radius, 16dp padding). */
internal val LocalOIUInsideCard = compositionLocalOf { false }

/** True for the items of a Grid or a Carousel: a flow container there sizes its type as a card does. */
internal val LocalOIUCell = compositionLocalOf { false }

/** True for a photo beside text in a Row (an Image, or the only child of a Box there): it is drawn 4:3. */
internal val LocalOIURowPhoto = compositionLocalOf { false }

/** True for the direct children of a Form: a field there fills the form's width (a Col or Row inside decides again). */
internal val LocalOIUFormField = compositionLocalOf { false }

/** True for the first Row of a Card: its small title and the text after it read as the card's title and subtitle. */
internal val LocalOIUOpeningRow = compositionLocalOf { false }

/**
 * What one of the library's own components tells the container it sits in, as its CSS does (a Box's
 * `flex` and px width, a Spacer's `flex: 1`). Set with [oiuFlexChild] on the component's outermost view.
 */
@Immutable
internal data class OIUFlexChild(
    /** flex-grow: a share of a row's free space (a column's, when its height is fixed). */
    val grow: Float = 0f,
    /** A px width: a crowded row does not shrink it. */
    val fixedWidth: Boolean = false,
    /** A width of its own: a stretching column leaves it. */
    val ownWidth: Boolean = false,
)

/** Tells the enclosing Col, Row, Box or Card how this view takes part in its layout. */
internal fun Modifier.oiuFlexChild(child: OIUFlexChild): Modifier = layoutId(child)

// ---- The children as the container sees them ----

/** One child of a container: its node, and the component it is (null for text). */
@Immutable
internal class OIUPanelChild(val node: OIUNode) {
    private val element = node.value as? OpenUIElement
    val type: String? = element?.typeName
    val props: OpenUIObject? = element?.props

    fun string(prop: String): String? = props?.get(prop)?.stringOrNull()

    /** A Row, or a Box in the row direction. */
    val isRow: Boolean get() = type == "Row" || type == "Box" && string("direction") == "row"

    /** A Title at size sm or md (md is its default). */
    val isSmallTitle: Boolean get() = type == "Title" && string("size").let { it == null || it == "sm" || it == "md" }

    /** A Box whose only child is an Image: in a Row it is sized as the photo is. */
    val isPhotoBox: Boolean get() = type == "Box" &&
        ((props?.get("children") as? OpenUIArray)?.let { listOf(OIUNode.Any(it)) } ?: emptyList())
            .flattened().singleOrNull()?.typeName == "Image"

    /** The component names among this child's own children. */
    fun childTypes(): List<String> =
        ((props?.get("children") as? OpenUIArray)?.let { listOf(OIUNode.Any(it)) } ?: emptyList())
            .flattened().mapNotNull { it.typeName }
}

/** How a child takes part in a flex layout, from its component (upstream's per-child CSS rules). */
internal enum class OIUFlexRole {
    /** Shrinks with a crowded row and stretches across a column: text, containers, most components. */
    Flexible,
    /** Keeps its own width (`flex: none`) and keeps to the start of a stretching column: Badge, Icon, Button, ... */
    Rigid,
    /** Fills a column's width whatever its alignment: Divider, Card, Image. */
    Full,
    /** A photo beside text in a row (an Image, or a Box holding only one): a third of the row, 120 to 200dp. */
    Photo,
}

private val RIGID = setOf("Badge", "Icon", "IconButton", "Button", "Popover", "Checkbox")

internal fun OIUPanelChild.role(row: Boolean): OIUFlexRole = when {
    type == "Image" -> if (row) OIUFlexRole.Photo else OIUFlexRole.Full
    row && isPhotoBox -> OIUFlexRole.Photo
    type in RIGID -> OIUFlexRole.Rigid
    !row && (type == "Divider" || type == "Card") -> OIUFlexRole.Full
    else -> OIUFlexRole.Flexible
}

/**
 * The margin above a child of type [child] after one of type [previous] in a column spaced like an
 * article (upstream's flow.styles.ts): 24dp between the blocks of a page-level column, 12dp inside a
 * card or a nested column and after a title, 8dp from a title to its own text, caption or badge row
 * ([badgeRow]: a Row holding a Badge), 4dp from an eyebrow caption to its title.
 */
internal fun flowMargin(previous: String?, child: String?, badgeRow: Boolean, nested: Boolean, card: Boolean, spacing: IntelligentSpacing): Dp {
    if (previous == null) return 0.dp
    val title = previous == "Title"
    return when {
        title && (child == "Text" || child == "Caption" || badgeRow) -> spacing.inner
        previous == "Caption" && child == "Title" -> spacing.tight
        title || nested || card || previous == "Text" && child == "Text" -> spacing.group
        else -> spacing.section
    }
}

/** Upstream's Celebration draws nothing in place: CSS sibling rules skip it. */
private val OIUPanelChild.inFlow: Boolean get() = type != "Celebration"

// ---- The panel ----

/** How a container lays out its children. */
@Immutable
internal data class OIUPanelSpec(
    val row: Boolean,
    /** Space between children; null spaces a column's blocks like an article. */
    val gap: Dp?,
    val align: OIUAlign? = null,
    val justify: OIUJustify? = null,
    val wrap: Boolean = false,
    /** A Card: its blocks are spaced at the group size, and its type is card-sized. */
    val card: Boolean = false,
)

/**
 * Lays out [children] as [spec] says, inside [modifier] (the container's own size, padding and
 * decoration). Each child is told what it is to this container: card-sized type, its flow nesting.
 */
@Composable
internal fun OIUPanel(children: List<OIUNode>, spec: OIUPanelSpec, modifier: Modifier = Modifier) {
    val spacing = IntelligentUITheme.spacing
    val nestedFlow = LocalOIUInsideFlow.current
    val cell = LocalOIUCell.current
    val openingRow = LocalOIUOpeningRow.current
    val flow = !spec.row && spec.gap == null
    val placed = remember(children, spec, nestedFlow, cell, openingRow, spacing) {
        placeChildren(children.flattened().map(::OIUPanelChild), spec, nestedFlow, cell, openingRow, spacing)
    }
    // A statement listed twice must be drawn in one render call (see OIUNodes): then the children
    // share one slot and are placed with the column's or row's plain spacing.
    val repeated = remember(placed) { placed.map { it.child.node }.hasRepeatedElement() }

    val textAlign = when (spec.align) {
        OIUAlign.center -> TextAlign.Center
        OIUAlign.end -> TextAlign.End
        else -> null
    }
    // The slots are made again only for other child values (see rememberOIUDraw). What each is told
    // (its card-sized type, whether it opens a card) is read from state, so a change of that reruns the
    // slot's locals and skips the child's render call, which keeps the view it drew.
    val current = rememberUpdatedState(placed)
    val opening = rememberUpdatedState(openingRow)
    // A Box that is a row's photo passes that on to the Image it holds.
    val photoBox = rememberUpdatedState(LocalOIURowPhoto.current && !spec.row)
    val contents: List<@Composable () -> Unit> = remember(OIUSameValues(children), repeated) {
        if (repeated) {
            listOf { OIUNodes(children) }
        } else {
            // These values, not `placed`'s: an equal earlier list may have made `placed`.
            children.flattened().mapIndexed { i, node ->
                @Composable {
                    key(i) {
                        val now = current.value.getOrNull(i)
                        CompositionLocalProvider(
                            LocalOIUCardText provides now?.text,
                            LocalOIUOpeningRow provides (opening.value || now?.opensCard == true),
                            LocalOIUCell provides false,
                            LocalOIUFormField provides false,
                            LocalOIURowPhoto provides (now?.role == OIUFlexRole.Photo ||
                                photoBox.value && current.value.size == 1 && now?.child?.type == "Image"),
                        ) { OIUPlace(i) { OIUNodeItem(node) } }
                    }
                }
            }
        }
    }
    val baseStyle = LocalOIUTextStyle.current
    CompositionLocalProvider(
        LocalOIUInsideFlow provides (flow || nestedFlow),
        LocalOIUTextStyle provides if (!spec.row && textAlign != null) baseStyle.copy(textAlign = textAlign) else baseStyle,
    ) {
        val policy = remember(spec, placed, repeated, nestedFlow, spacing) {
            // A photo beside text (upstream's media row): top-aligned, 16dp from the text.
            val media = spec.row && placed.any { it.child.type == "Image" }
            OIUFlexPolicy(
                spec = if (media) spec.copy(align = OIUAlign.start) else spec,
                gap = if (media) spacing.groupLg else spec.gap ?: if (spec.row) spacing.inner else 0.dp,
                children = if (repeated) emptyList() else placed,
                // Children sharing one slot: a flow column spaces them all as it spaces plain blocks.
                sharedMargin = if (spec.card || nestedFlow) spacing.group else spacing.section,
            )
        }
        Layout(contents, modifier, policy)
    }
}

/**
 * What a container tells each of [items]: its flow margin, its flex role, its card-sized type, and
 * whether it is a Card's opening row (upstream's sibling selectors, worked out in order).
 */
private fun placeChildren(
    items: List<OIUPanelChild>,
    spec: OIUPanelSpec,
    nestedFlow: Boolean,
    cell: Boolean,
    openingRow: Boolean,
    spacing: IntelligentSpacing,
): List<OIUPlacedChild> {
    val flow = !spec.row && spec.gap == null
    val second = items.filter { it.inFlow }.getOrNull(1)
    val placed = ArrayList<OIUPlacedChild>(items.size)
    var previous: OIUPanelChild? = null
    for (child in items) {
        val margin = if (flow && previous != null) {
            // A component after text is a new block too: text has no type, so it counts as a plain block.
            flowMargin(previous.type ?: "", child.type, child.isRow && "Badge" in child.childTypes(), nestedFlow, spec.card, spacing)
        } else {
            0.dp
        }
        val openingTitle = child.isSmallTitle && (spec.card && previous == null || openingRow)
        val subtitle = (child.type == "Text" || child.type == "Caption") && previous?.isSmallTitle == true &&
            (spec.card && child === second || openingRow)
        val text = cardText(child.type, child.string("size"), direct = spec.card || cell && flow, opener = openingTitle, subtitle = subtitle)
        // A subtitle sits 2dp lower; in a flow column the title's 8dp margin already holds it.
        val extra = if (subtitle && !flow) 2.dp else 0.dp
        placed.add(OIUPlacedChild(child, margin + extra, child.role(spec.row), text, opensCard = spec.card && previous == null && child.isRow))
        if (child.inFlow) previous = child
    }
    return placed
}

/**
 * [children] as the slots of a multi-content Layout, one item each (nested lists flattened), for a
 * layout that places items one by one (Grid, Carousel). A statement listed twice is drawn in one
 * render call (see [OIUNodes]), so then all of them share one slot.
 */
@Composable
internal fun rememberOIUItemSlots(children: List<OIUNode>): List<@Composable () -> Unit> = remember(OIUSameValues(children)) {
    val items = children.flattened()
    if (items.hasRepeatedElement()) {
        listOf { OIUNodes(children) }
    } else {
        items.mapIndexed { i, node -> @Composable { key(i) { OIUPlace(i) { OIUNodeItem(node) } } } }
    }
}

/** A child as its container places it. */
@Immutable
internal data class OIUPlacedChild(
    val child: OIUPanelChild,
    /** The flow margin above it in a column (0 elsewhere). */
    val margin: Dp,
    val role: OIUFlexRole,
    /** The card-sized type it draws in, or null. */
    val text: OIUCardText?,
    /** The first Row of a Card. */
    val opensCard: Boolean,
)

/** One placed view: its slot's child (null when unknown) and its measurable. */
private class OIUFlexEntry(val measurable: Measurable, val placed: OIUPlacedChild?, val first: Boolean) {
    val data: OIUFlexChild? = measurable.layoutId as? OIUFlexChild
    val grow: Float get() = data?.grow ?: 0f
    val role: OIUFlexRole get() = when {
        // A row's photo is sized by the row, whatever width its Box asks for.
        placed?.role == OIUFlexRole.Photo -> OIUFlexRole.Photo
        data?.fixedWidth == true -> OIUFlexRole.Rigid
        else -> placed?.role ?: OIUFlexRole.Flexible
    }
    var placeable: Placeable? = null
}

/** The least width a shrinking row item (text, a container) is worth drawing in: below it words break apart. */
private val MIN_SHRINK_SHARE = 72.dp

/** CSS flexbox as the library's containers use it: one line or wrapped lines, gap or flow margins. */
private class OIUFlexPolicy(
    private val spec: OIUPanelSpec,
    private val gap: Dp,
    private val children: List<OIUPlacedChild>,
    private val sharedMargin: Dp,
) : MultiContentMeasurePolicy {

    override fun MeasureScope.measure(measurables: List<List<Measurable>>, constraints: Constraints): MeasureResult {
        val entries = measurables.flatMapIndexed { slot, list ->
            list.mapIndexed { i, m -> OIUFlexEntry(m, children.getOrNull(slot), first = i == 0) }
        }
        return if (spec.row) row(entries, constraints) else column(entries, constraints)
    }

    private fun MeasureScope.column(entries: List<OIUFlexEntry>, c: Constraints): MeasureResult {
        val gapPx = gap.roundToPx()
        val bounded = c.hasBoundedWidth
        val width = c.maxWidth
        val align = spec.align ?: OIUAlign.stretch
        fun margin(i: Int, e: OIUFlexEntry): Int =
            when {
                i == 0 -> 0
                spec.gap != null -> gapPx
                e.placed == null -> sharedMargin.roundToPx()
                e.first -> e.placed.margin.roundToPx()
                else -> 0
            }
        val spaces = entries.indices.sumOf { margin(it, entries[it]) }
        // flex-grow in a column only shares a height the column was given.
        val fixedHeight = c.hasBoundedHeight && c.minHeight == c.maxHeight
        val growing = fixedHeight && entries.any { it.grow > 0f }
        var used = spaces
        fun crossConstraints(e: OIUFlexEntry, maxHeight: Int): Constraints {
            val stretch = bounded && e.data?.ownWidth != true && when (e.role) {
                OIUFlexRole.Full -> true
                OIUFlexRole.Rigid -> false
                else -> align == OIUAlign.stretch
            }
            return Constraints(if (stretch) width else 0, width, 0, maxHeight)
        }
        for (e in entries) if (!growing || e.grow <= 0f) {
            val maxH = if (c.hasBoundedHeight) max(0, c.maxHeight - used) else Constraints.Infinity
            e.placeable = e.measurable.measure(crossConstraints(e, maxH)).also { used += it.height }
        }
        if (growing) {
            val free = max(0, c.maxHeight - used)
            val total = entries.sumOf { it.grow.toDouble() }.toFloat()
            for (e in entries) if (e.grow > 0f) {
                val h = (free * e.grow / total).roundToInt()
                val cc = crossConstraints(e, h)
                e.placeable = e.measurable.measure(Constraints(cc.minWidth, cc.maxWidth, h, h)).also { used += it.height }
            }
        }
        val contentWidth = entries.maxOfOrNull { it.placeable?.width ?: 0 } ?: 0
        val w = if (bounded) contentWidth.coerceIn(c.minWidth, c.maxWidth) else max(contentWidth, c.minWidth)
        val h = used.coerceIn(c.minHeight, c.maxHeight)
        val (start, between) = justify(h - used, entries.size)
        return layout(w, h) {
            var y = start
            entries.forEachIndexed { i, e ->
                val p = e.placeable ?: return@forEachIndexed
                y += margin(i, e) + if (i > 0) between else 0
                val x = when {
                    e.role == OIUFlexRole.Full || align == OIUAlign.start || align == OIUAlign.stretch -> 0
                    align == OIUAlign.center -> (w - p.width) / 2
                    else -> w - p.width
                }
                p.placeRelative(x, y)
                y += p.height
            }
        }
    }

    private fun MeasureScope.row(entries: List<OIUFlexEntry>, c: Constraints): MeasureResult {
        if (spec.wrap && c.hasBoundedWidth) return wrappedRow(entries, c)
        val gapPx = gap.roundToPx()
        val gaps = gapPx * max(0, entries.size - 1)
        val cross = Constraints(maxHeight = c.maxHeight)
        if (!c.hasBoundedWidth) {
            for (e in entries) e.placeable = e.measurable.measure(cross)
        } else {
            var remaining = max(0, c.maxWidth - gaps)
            // Items that keep their own width first, then the shrinkable ones share what is left (the
            // last ones first: a row's value at the end is short, its label may wrap), then the grow.
            for (e in entries) if (e.grow <= 0f && (e.role == OIUFlexRole.Rigid || e.role == OIUFlexRole.Photo)) {
                // A rigid item is measured against the whole row, never against what is left of it: squeezed
                // into the leftover it would break its label into a tower of short lines.
                // A photo shrinks into what is left of the line (the third of three photos, short by the
                // gaps). With nothing left it keeps its size and the row wraps (below): what is left can be
                // less than nothing after a full-width Button.
                val photo = (c.maxWidth / 3).coerceIn(120.dp.roundToPx(), 200.dp.roundToPx()).coerceAtMost(c.maxWidth)
                val max = if (e.role != OIUFlexRole.Photo) c.maxWidth else if (remaining > 0) min(photo, remaining) else photo
                val min = if (e.role == OIUFlexRole.Photo) max else 0
                e.placeable = e.measurable.measure(Constraints(min, max, 0, c.maxHeight)).also { remaining -= it.width }
            }
            val shrinking = entries.filter { it.grow <= 0f && it.placeable == null }
            // The rigid items do not fit on one line, or leave the others less than a word's width
            // (a full-width Button beside a Caption): the row breaks into lines, as a narrow screen needs.
            // Upstream's CSS lets such a row overflow its container instead.
            if (remaining < 0 || shrinking.isNotEmpty() && remaining / shrinking.size < MIN_SHRINK_SHARE.roundToPx()) {
                return wrappedRow(entries, c)
            }
            shrinking.asReversed().forEachIndexed { done, e ->
                val share = max(0, remaining) / (shrinking.size - done)
                e.placeable = e.measurable.measure(Constraints(0, share, 0, c.maxHeight)).also { remaining -= it.width }
            }
            val total = entries.sumOf { it.grow.toDouble() }.toFloat()
            val free = max(0, remaining)
            for (e in entries) if (e.grow > 0f) {
                val w = (free * e.grow / total).roundToInt()
                e.placeable = e.measurable.measure(Constraints(w, w, 0, c.maxHeight))
            }
        }
        val used = entries.sumOf { it.placeable?.width ?: 0 } + gaps
        val contentHeight = entries.maxOfOrNull { it.placeable?.height ?: 0 } ?: 0
        val w = if (c.hasBoundedWidth) max(used, c.minWidth).coerceAtMost(c.maxWidth) else max(used, c.minWidth)
        val h = contentHeight.coerceIn(c.minHeight, c.maxHeight)
        val (start, between) = justify(w - used, entries.size)
        return layout(w, h) {
            var x = start
            entries.forEachIndexed { i, e ->
                val p = e.placeable ?: return@forEachIndexed
                if (i > 0) x += gapPx + between
                p.placeRelative(x, crossOffset(h, p.height))
                x += p.width
            }
        }
    }

    /** `flex-wrap: wrap`: items at their own width, broken into lines; a line's free space goes to its growing items. */
    private fun MeasureScope.wrappedRow(entries: List<OIUFlexEntry>, c: Constraints): MeasureResult {
        val gapPx = gap.roundToPx()
        // An item the one-line pass already measured keeps that measurement (a view is measured once).
        for (e in entries) if (e.placeable == null) e.placeable = e.measurable.measure(Constraints(0, c.maxWidth, 0, c.maxHeight))
        val lines = ArrayList<List<OIUFlexEntry>>()
        var line = ArrayList<OIUFlexEntry>()
        var x = 0
        for (e in entries) {
            val pw = e.placeable?.width ?: 0
            if (line.isNotEmpty() && x + gapPx + pw > c.maxWidth) {
                lines.add(line); line = ArrayList(); x = 0
            }
            x += (if (line.isEmpty()) 0 else gapPx) + pw
            line.add(e)
        }
        if (line.isNotEmpty()) lines.add(line)
        val heights = lines.map { l -> l.maxOf { it.placeable?.height ?: 0 } }
        val w = c.maxWidth
        val h = (heights.sum() + gapPx * max(0, lines.size - 1)).coerceIn(c.minHeight, c.maxHeight)
        return layout(w, h) {
            var y = 0
            lines.forEachIndexed { li, l ->
                val used = l.sumOf { it.placeable?.width ?: 0 } + gapPx * (l.size - 1)
                val free = max(0, w - used)
                val growTotal = l.sumOf { it.grow.toDouble() }.toFloat()
                val (start, between) = if (growTotal > 0f) 0 to 0 else justify(free, l.size)
                var lx = start
                l.forEachIndexed { i, e ->
                    val p = e.placeable ?: return@forEachIndexed
                    if (i > 0) lx += gapPx + between
                    p.placeRelative(lx, y + crossOffset(heights[li], p.height))
                    // A growing item (a Spacer) takes its share of the line as space after it.
                    lx += p.width + if (growTotal > 0f) (free * e.grow / growTotal).roundToInt() else 0
                }
                y += heights[li] + gapPx
            }
        }
    }

    /** A row item's offset on the cross axis: centred by default (upstream's Row), stretch as start. */
    private fun crossOffset(line: Int, size: Int): Int = when (spec.align) {
        OIUAlign.start, OIUAlign.stretch -> 0
        OIUAlign.end -> line - size
        OIUAlign.center, null -> (line - size) / 2
    }

    /** Where the first item starts and the extra space between items, for [free] space on the main axis. */
    private fun justify(free: Int, count: Int): Pair<Int, Int> {
        if (free <= 0) return 0 to 0
        return when (spec.justify) {
            OIUJustify.center -> free / 2 to 0
            OIUJustify.end -> free to 0
            OIUJustify.between -> 0 to if (count > 1) free / (count - 1) else 0
            OIUJustify.start, null -> 0 to 0
        }
    }
}
