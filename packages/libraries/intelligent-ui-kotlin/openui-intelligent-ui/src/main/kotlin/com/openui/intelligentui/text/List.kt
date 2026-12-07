// List and ListItem: upstream's lib/List over components/List. Rows of a marker lane and a body: dots,
// numbers in ink circles, step chips (one or two ASCII letters or digits), or custom markers (a time, an
// emoji) in a wide lane. A timeline rings its markers and joins them with a line. An item's body is its
// title (medium when its row, or a row above it, is rich), an optional muted description and its
// children: inline components share a line, each block takes a line of its own.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIElement
import java.text.BreakIterator

/** List's markers. */
public enum class OIUListMarker { bullet, number, none }

/** One item of a List: words, or a ListItem. */
public sealed interface OIUListEntry {
    @JvmInline public value class Text(public val v: String) : OIUListEntry
    @JvmInline public value class Item(public val v: OIUListItemComponent) : OIUListEntry
}

/** marker replaces the bullet or number, e.g. a time or an emoji. */
@OpenUIName("ListItem")
@OpenUIComponent
@Composable
public fun OIUListItem(
    title: String,
    modifier: Modifier = Modifier,
    description: String? = null,
    marker: String? = null,
    children: List<OIUNode>? = null,
) {
    // A List draws its items; on its own an item shows its content (its marker belongs to a List).
    ListItemBody(title, description, children, modifier)
}

/** timeline joins the markers with a line. */
@OpenUIName("List")
@OpenUIComponent
@Composable
public fun OIUList(items: List<OIUListEntry>, modifier: Modifier = Modifier, marker: OIUListMarker? = null, timeline: Boolean? = null) {
    // Read here, not inside remember: an item whose marker changed is still an equal item, so the
    // markers themselves key the plan.
    val markers = items.map { (it as? OIUListEntry.Item)?.v?.marker }
    // Upstream's `@media (max-width: 640px)`: the window's width stands in for the viewport.
    val compact = LocalWindowInfo.current.containerDpSize.width <= 640.dp
    val plan = remember(markers, marker, timeline, compact) { ListPlan.of(markers, marker, timeline == true, compact) }
    val base = inheritedTextStyle
    val emDp = with(LocalDensity.current) { base.em.toDp() }
    val inheritedRich = LocalOIURichListTitle.current
    val colors = IntelligentUITheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(if (plan.timeline) 0.dp else 10.dp)) {
        items.forEachIndexed { i, entry ->
            val item = (entry as? OIUListEntry.Item)?.v
            val row = plan.rows[i]
            val rich = item != null && (!item.description.isNullOrEmpty() || item.children != null)
            val last = i == items.lastIndex
            val bottom = when {
                plan.timeline -> if (last) 0.dp else 18.dp
                rich -> 4.dp
                else -> 0.dp
            }
            val rowModifier = Modifier
                .fillMaxWidth()
                .then(if (plan.line && !last) Modifier.drawBehind { drawTimelineLine(plan, emDp, colors) } else Modifier)
                .then(if (row.timeDot) Modifier.drawBehind { drawTimeDot(plan, emDp, colors) } else Modifier)
                .padding(bottom = bottom)
            val place = when {
                plan.layout == ListLayout.Stack -> ListRowPlace.Stack
                row.hidden -> ListRowPlace.InLane
                else -> ListRowPlace.Beside
            }
            // One layout for every kind of row, so the body keeps its place in the composition when the
            // kind changes: while a message streams the marker argument arrives after the items, so a
            // "none" list starts as a bulleted one, and a body composed anew at that point would lose
            // the views of its children.
            ListRowLayout(
                place,
                plan.lane,
                plan.gap,
                rowModifier,
                marker = { if (place == ListRowPlace.Beside || (place == ListRowPlace.Stack && row.custom != null)) MarkerCell(plan, row, i, emDp) },
            ) {
                when (entry) {
                    // Each item is a place of its own, so unnamed Forms and inputs in two items keep apart.
                    is OIUListEntry.Item -> CompositionLocalProvider(LocalOIURichListTitle provides (rich || inheritedRich)) {
                        OIUPlace(i) { ListItemBody(entry.v.title, entry.v.description, entry.v.children, Modifier) }
                    }
                    is OIUListEntry.Text -> OIUInlineText(entry.v, inheritedTextStyle)
                }
            }
        }
    }
}

/** Where a row puts its body: under its marker, in the marker lane (a hidden marker), or beside the marker. */
private enum class ListRowPlace { Stack, InLane, Beside }

/**
 * One row of a List, as wide as it is allowed: [marker] (which may draw nothing) and [body], which
 * each draw at most one view.
 */
@Composable
private fun ListRowLayout(
    place: ListRowPlace,
    lane: Dp,
    gap: Dp,
    modifier: Modifier,
    marker: @Composable () -> Unit,
    body: @Composable () -> Unit,
) {
    Layout(
        {
            Box(Modifier.layoutId(ListRowSlot.Marker)) { marker() }
            Box(Modifier.layoutId(ListRowSlot.Body), propagateMinConstraints = true) { body() }
        },
        modifier,
    ) { measurables, constraints ->
        val markerBox = measurables.first { it.layoutId == ListRowSlot.Marker }
        val bodyBox = measurables.first { it.layoutId == ListRowSlot.Body }
        val bounded = constraints.hasBoundedWidth
        val width = constraints.maxWidth
        fun exactly(w: Int) = if (bounded) Constraints.fixedWidth(w.coerceIn(0, width)) else Constraints()
        val m = markerBox.measure(Constraints(maxWidth = width))
        val b: Placeable
        val bodyX: Int
        val bodyY: Int
        when (place) {
            // One column: a custom marker above its body (grid auto-placement), else the body alone.
            ListRowPlace.Stack -> {
                b = bodyBox.measure(exactly(width))
                bodyX = 0
                bodyY = m.height
            }
            // A hidden marker leaves the body as the grid's first cell: in the marker lane.
            ListRowPlace.InLane -> {
                b = bodyBox.measure(Constraints.fixedWidth(lane.roundToPx().coerceAtMost(width)))
                bodyX = 0
                bodyY = 0
            }
            ListRowPlace.Beside -> {
                val x = m.width + gap.roundToPx()
                b = bodyBox.measure(exactly(width - x))
                bodyX = x
                bodyY = 0
            }
        }
        val w = if (bounded) width else maxOf(m.width, bodyX + b.width)
        val h = maxOf(m.height, bodyY + b.height)
        layout(w.coerceIn(constraints.minWidth, constraints.maxWidth), h.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            m.placeRelative(0, 0)
            b.placeRelative(bodyX, bodyY)
        }
    }
}

private enum class ListRowSlot { Marker, Body }

/** How a List lays out its marker lane (upstream's layout classes). */
internal enum class ListLayout { Stack, Dots, Lane, Wide, WideTimeline }

/** One row's marker: the item's custom marker (non-empty) and how it draws. */
internal data class ListRow(val custom: String?, val step: Boolean, val hidden: Boolean, val timeDot: Boolean)

/** What a List's props decide, before drawing: pure, so the rules are tested on their own. */
internal data class ListPlan(
    val marker: OIUListMarker,
    val timeline: Boolean,
    val wide: Boolean,
    val layout: ListLayout,
    val rows: List<ListRow>,
    /** A narrow window (640dp or less): the wide lane is narrower. */
    val compact: Boolean = false,
) {
    /** The marker lane's width. */
    val lane: Dp get() = when (layout) {
        ListLayout.Stack -> 0.dp
        ListLayout.Dots -> 14.dp
        ListLayout.Lane -> 24.dp
        ListLayout.Wide, ListLayout.WideTimeline -> if (compact) 64.dp else 76.dp
    }

    /** The gap between the lane and the body. */
    val gap: Dp get() = when (layout) {
        ListLayout.Stack, ListLayout.Lane -> 12.dp
        ListLayout.Dots -> 8.dp
        ListLayout.Wide -> if (compact) 20.dp else 16.dp
        ListLayout.WideTimeline -> if (compact) 20.dp else 24.dp
    }

    /** Whether the timeline line joins the markers. */
    val line: Boolean get() = timeline && (marker != OIUListMarker.none || wide)

    companion object {
        /** `^[0-9A-Za-z]{1,2}$`: a step chip's marker. */
        fun isStep(marker: String?): Boolean = marker != null && marker.length in 1..2 && marker.all { it in '0'..'9' || it in 'A'..'Z' || it in 'a'..'z' }

        /** One visible character that is not a letter or digit: an emoji, however many code units it takes. */
        fun isSymbol(marker: String?): Boolean {
            if (marker.isNullOrEmpty() || marker.any(Char::isLetterOrDigit)) return false
            val characters = BreakIterator.getCharacterInstance().apply { setText(marker) }
            return characters.next() == marker.length
        }

        /** The plan for items with these [markers] (null for a plain string item or no marker). */
        fun of(markers: List<String?>, marker: OIUListMarker?, timeline: Boolean, compact: Boolean = false): ListPlan {
            val kind = marker ?: OIUListMarker.bullet
            // Upstream counts UTF-16 units (JavaScript's length), so an emoji with a variation selector
            // takes the wide lane meant for a time. Here an emoji is one character: it takes the 24dp lane,
            // which leaves the words room on a phone.
            val wide = markers.any { it != null && it.length > 2 && !isSymbol(it) }
            val customs = markers.map { it?.takeIf(String::isNotEmpty) }
            val chips = customs.any(::isStep)
            val symbols = customs.any(::isSymbol)
            val layout = when {
                wide -> if (timeline) ListLayout.WideTimeline else ListLayout.Wide
                chips || symbols -> ListLayout.Lane
                kind == OIUListMarker.none -> ListLayout.Stack
                kind == OIUListMarker.bullet && !timeline -> ListLayout.Dots
                else -> ListLayout.Lane
            }
            val rows = customs.map { custom ->
                val step = isStep(custom)
                ListRow(
                    custom = custom,
                    step = step,
                    hidden = custom == null && kind == OIUListMarker.none && layout != ListLayout.Stack,
                    timeDot = custom != null && !step && timeline && wide,
                )
            }
            return ListPlan(kind, timeline, wide, layout, rows, compact)
        }
    }
}

/** The vertical line from below this row's marker to the next row (`top: 1.7em; bottom: 0.15em`). */
private fun DrawScope.drawTimelineLine(plan: ListPlan, em: Dp, colors: IntelligentColors) {
    val x = if (plan.wide) (plan.lane + if (plan.compact) 9.dp else 7.dp).toPx() else 11.5.dp.toPx()
    val top = (em * 1.7f).toPx()
    val bottom = size.height - (em * 0.15f).toPx()
    if (bottom <= top) return
    drawRect(colors.borderStrong, Offset(mirror(x, 1.dp.toPx()), top), Size(1.dp.toPx(), bottom - top))
}

/** The ring just past a time on a wide timeline (`left: lane + 4px; top: 0.55em`). */
private fun DrawScope.drawTimeDot(plan: ListPlan, em: Dp, colors: IntelligentColors) {
    val d = 9.dp.toPx()
    val left = mirror((plan.lane + if (plan.compact) 6.dp else 4.dp).toPx(), d)
    val center = Offset(left + d / 2, (em * 0.55f).toPx() + d / 2)
    drawCircle(colors.canvas, d / 2, center)
    drawCircle(colors.ink, d / 2 - 1.dp.toPx(), center, style = Stroke(2.dp.toPx()))
}

/** An x measured from the start edge, as a left edge in this layout direction, for a thing [width] wide. */
private fun DrawScope.mirror(x: Float, width: Float): Float = if (layoutDirection == LayoutDirection.Rtl) size.width - x - width else x

@Composable
private fun MarkerCell(plan: ListPlan, row: ListRow, index: Int, em: Dp) {
    val c = IntelligentUITheme.colors
    val laneModifier = if (plan.layout == ListLayout.Stack) Modifier else Modifier.width(plan.lane)
    val numbered = plan.marker == OIUListMarker.number
    val tabular = TextStyle(fontFeatureSettings = "tnum", textAlign = TextAlign.Center)
    when {
        row.step -> Box(laneModifier.height(if (numbered) 24.dp else em * 1.55f), contentAlignment = Alignment.Center) {
            val chip = @Composable {
                BasicText(
                    row.custom.orEmpty(),
                    Modifier
                        .background(c.ink, CircleShape)
                        .defaultMinSize(minWidth = 20.dp, minHeight = 20.dp)
                        .padding(horizontal = 5.dp),
                    style = tabular.merge(TextStyle(color = c.onInk, fontSize = 12.sp, lineHeight = 20.sp, fontWeight = IntelligentUITheme.typography.medium)),
                )
            }
            if (numbered) Box(Modifier.size(24.dp).background(c.ink, CircleShape), contentAlignment = Alignment.Center) { chip() } else chip()
        }
        row.custom != null -> BasicText(
            row.custom,
            laneModifier.defaultMinSize(minHeight = em * 1.55f),
            style = TextStyle(color = c.muted, fontSize = 13.sp, lineHeight = em.value.sp * 1.55f, fontFeatureSettings = "tnum"),
        )
        numbered -> Box(laneModifier, contentAlignment = Alignment.TopCenter) {
            Box(Modifier.size(24.dp).background(c.ink, CircleShape), contentAlignment = Alignment.Center) {
                // Hidden from accessibility, as upstream's `aria-hidden` marker: the list order says it.
                BasicText(
                    (index + 1).toString(),
                    Modifier.clearAndSetSemantics { },
                    style = tabular.merge(TextStyle(color = c.onInk, fontSize = 13.sp, lineHeight = 13.sp)),
                )
            }
        }
        // A dot, or on a timeline a ring, centred in the lane on the first line.
        else -> Box(laneModifier.height(em * 1.55f), contentAlignment = Alignment.Center) {
            if (plan.timeline) {
                Spacer(Modifier.size(9.dp).background(c.canvas, CircleShape).border(2.dp, c.ink, CircleShape))
            } else {
                Spacer(Modifier.size(5.dp).background(c.faint, CircleShape))
            }
        }
    }
}

/** An item's title, description and children (upstream's ListItem view). */
@Composable
private fun ListItemBody(title: String, description: String?, children: List<OIUNode>?, modifier: Modifier) {
    val theme = IntelligentUITheme.current
    val base = inheritedTextStyle
    val rich = LocalOIURichListTitle.current
    Column(modifier) {
        OIUInlineText(title, if (rich) base.copy(fontWeight = theme.typography.medium) else base)
        if (!description.isNullOrEmpty()) {
            val small = base.copy(color = theme.colors.muted, fontSize = base.em * 0.93f, fontWeight = null)
            OIUInlineText(description, small.lineHeightFactor(1.55f), Modifier.padding(top = 2.dp))
        }
        // An empty list still opens the children block, as upstream (`children !== undefined`).
        if (children != null) ListChildren(children, Modifier.padding(top = 8.dp))
    }
}

/**
 * Whether a child of a ListItem takes a line of its own: everything but text, the inline components,
 * a Button or SegmentedControl without `block`, and an inline Math.
 */
internal fun isBlockChild(node: OIUNode): Boolean {
    val element = node.value as? OpenUIElement ?: return false
    fun flag(name: String) = element.props[name]?.boolOrNull() == true
    return when (element.typeName) {
        "Badge", "Link", "Icon", "IconButton", "Label", "Checkbox", "Popover" -> false
        "Button", "SegmentedControl" -> flag("block")
        "Math" -> !flag("inline")
        else -> true
    }
}

/**
 * A ListItem's children in block flow: inline children share a line (wrapping, centred on it), each
 * block child gets the whole width on a line of its own. One render call draws them all; the drawn
 * views line up with [flattened] children in order (each draws one view), and a view past that list
 * is treated as a block.
 */
@Composable
private fun ListChildren(children: List<OIUNode>, modifier: Modifier) {
    val blocks = remember(children) { children.flattened().map(::isBlockChild) }
    Layout({ OIUNodes(children) }, modifier.fillMaxWidth()) { measurables, constraints ->
        val width = constraints.maxWidth
        val placed = ArrayList<Triple<Placeable, Int, Int>>(measurables.size)
        val line = ArrayList<Pair<Placeable, Int>>()
        var x = 0
        var y = 0
        var lineHeight = 0
        var widest = 0
        fun finishLine() {
            for ((p, px) in line) placed.add(Triple(p, px, y + (lineHeight - p.height) / 2))
            line.clear()
            widest = maxOf(widest, x)
            y += lineHeight
            x = 0
            lineHeight = 0
        }
        measurables.forEachIndexed { i, m ->
            val block = blocks.getOrElse(i) { true }
            val p = m.measure(Constraints(maxWidth = width))
            if (block || (x > 0 && constraints.hasBoundedWidth && x + p.width > width)) finishLine()
            line.add(p to x)
            x += p.width
            lineHeight = maxOf(lineHeight, p.height)
            if (block) finishLine()
        }
        finishLine()
        val w = if (constraints.hasBoundedWidth) width else widest
        layout(w.coerceIn(constraints.minWidth, constraints.maxWidth), y.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            for ((p, px, py) in placed) p.placeRelative(px, py)
        }
    }
}
