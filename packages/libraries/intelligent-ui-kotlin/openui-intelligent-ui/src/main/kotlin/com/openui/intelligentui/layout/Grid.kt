// Grid: upstream's lib/Grid over components/Grid. Equal tracks (CSS `repeat(n, minmax(0, 1fr))`), or
// with minChildWidth as many tracks as fit at that width, at most `columns` (CSS auto-fill); each
// child takes the next cell in source order.
package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MultiContentMeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.unit.Constraints
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

/** Equal columns, 1 to 12 (default 2). With minChildWidth (px), columns drop on narrow screens. */
@OpenUIName("Grid")
@OpenUIComponent
@Composable
public fun OIUGrid(
    children: List<OIUNode>,
    modifier: Modifier = Modifier,
    columns: Double? = null,
    minChildWidth: Double? = null,
    gap: Double? = null,
) {
    val count = gridColumns(columns)
    val gapDp = (space(gap) ?: IntelligentUITheme.spacing.group).value
    // Upstream tests `minChildWidth ?`: 0 (and NaN) mean none.
    val minimum = minChildWidth?.takeIf { it != 0.0 && !it.isNaN() }?.let { maxOf(0.0, it).toFloat() }
    val policy = remember(count, gapDp, minimum) { GridPolicy(count, gapDp, minimum) }
    CompositionLocalProvider(LocalOIUCell provides true) {
        Layout(rememberOIUItemSlots(children), modifier, policy)
    }
}

/** Upstream's `Math.min(12, Math.max(1, Math.round(columns ?? 2)))`. */
internal fun gridColumns(columns: Double?): Int {
    val n = columns ?: 2.0
    if (n.isNaN()) return 2
    return floor(n + 0.5).coerceIn(1.0, 12.0).toInt()
}

/**
 * How many tracks a grid of [width] shows: [columns], or with [minimum] as many as fit at that width
 * (CSS auto-fill: a track is at least `max(minimum, (width - (columns - 1) * gap) / columns)`, never
 * wider than the grid), at least one.
 */
internal fun gridTracks(width: Float, columns: Int, gap: Float, minimum: Float?): Int {
    minimum ?: return columns
    val track = max(minimum, (width - (columns - 1) * gap) / columns).coerceAtMost(width).coerceAtLeast(1f)
    return floor((width + gap) / (track + gap)).toInt().coerceIn(1, columns)
}

/** Rows of equal tracks; each row as tall as its tallest cell, cells at the top. Gap in dp. */
private class GridPolicy(private val columns: Int, private val gapDp: Float, private val minimum: Float?) : MultiContentMeasurePolicy {
    override fun MeasureScope.measure(measurables: List<List<Measurable>>, constraints: Constraints): MeasureResult {
        val cells = measurables.flatten()
        val gap = gapDp * density
        val placeables: List<Placeable>
        val count: Int
        val track: Float
        if (constraints.hasBoundedWidth) {
            val width = constraints.maxWidth.toFloat()
            count = gridTracks(width / density, columns, gapDp, minimum)
            track = max(0f, (width - (count - 1) * gap) / count)
            val w = track.toInt()
            placeables = cells.map { it.measure(Constraints(w, w, 0, constraints.maxHeight)) }
        } else {
            // No width to divide (a grid in a scrolling row): each cell at its own width, tracks as wide as the widest.
            count = if (minimum != null) 1 else columns
            placeables = cells.map { it.measure(Constraints(maxHeight = constraints.maxHeight)) }
            track = (placeables.maxOfOrNull { it.width } ?: 0).toFloat()
        }
        val heights = placeables.chunked(count).map { row -> row.maxOf { it.height } }
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else (count * track + (count - 1) * gap).roundToInt()
        val height = (heights.sum() + gap * max(0, heights.size - 1)).roundToInt().coerceIn(constraints.minHeight, constraints.maxHeight)
        return layout(width, height) {
            var y = 0f
            placeables.chunked(count).forEachIndexed { r, row ->
                row.forEachIndexed { col, p -> p.placeRelative((col * (track + gap)).roundToInt(), y.roundToInt()) }
                y += heights[r] + gap
            }
        }
    }
}
