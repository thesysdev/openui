package com.openui.intelligentui.media.chart

import com.openui.intelligentui.functions.jsText
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.sign

internal data class ChartPoint(val x: Float, val y: Float)
internal data class ChartRect(val left: Float, val top: Float, val right: Float, val bottom: Float)
/** One line of a tooltip: a series (or a value's name), its value as text and its slot in the chart palette. */
internal data class ChartHitItem(val name: String, val value: String, val colorIndex: Int)

/** What a pointer is on. [text] is the whole of it as plain text; [label] and [items] are the same, in parts, for a tooltip. */
internal data class ChartHit(
    val rowIndex: Int,
    val seriesIndex: Int?,
    val text: String,
    val label: String = text.substringBefore('\n'),
    val items: List<ChartHitItem> = emptyList(),
)
internal data class ChartLegendEntry(
    val key: String,
    val label: String,
    /** Zero-based slot in the six-color chart palette. */
    val colorIndex: Int,
    val hidden: Boolean,
    val value: String? = null,
)

internal data class ChartBar(
    val bounds: ChartRect,
    val colorIndex: Int,
    val rowIndex: Int,
    val seriesIndex: Int,
    val start: Double,
    val end: Double,
    /** The end of the bar that is rounded: 1 its top, -1 its bottom, 0 neither (a segment inside a stack). */
    val roundedEnd: Int = 0,
)

internal data class ChartCurve(
    val seriesIndex: Int,
    val colorIndex: Int,
    val points: List<ChartPoint>,
    /** For areas, join the upper polyline to this polyline in reverse order and close the path. */
    val baseline: List<ChartPoint>,
)

internal data class ChartDot(val position: ChartPoint, val colorIndex: Int, val hit: ChartHit)
internal data class ChartPlot(val width: Float, val height: Float)

internal sealed interface ChartGeometry {
    val legend: List<ChartLegendEntry>

    /** Takes a point in plot coordinates. Scatter uses a 30-unit radius. */
    fun hit(point: ChartPoint): ChartHit?
}

internal data class CartesianGeometry(
    val plot: ChartPlot,
    override val legend: List<ChartLegendEntry>,
    val xTicks: List<ChartTick>,
    val yTicks: List<ChartTick>,
    val yScale: ChartScale,
    val xScale: ChartScale?,
    val bars: List<ChartBar>,
    val curves: List<ChartCurve>,
    val dots: List<ChartDot>,
    private val categoryHits: List<ChartHit>,
    private val scatterTargets: List<ChartDot>,
    private val barsChooseRightAtBoundary: Boolean,
) : ChartGeometry {
    override fun hit(point: ChartPoint): ChartHit? {
        if (plot.width <= 0 || plot.height <= 0 || point.x !in 0f..plot.width || point.y !in 0f..plot.height) return null
        if (xScale != null) {
            var distance = 30.0
            var nearest: ChartHit? = null
            for (target in scatterTargets) {
                val next = hypot((target.position.x - point.x).toDouble(), (target.position.y - point.y).toDouble())
                if (next < distance || (nearest == null && next == distance)) {
                    distance = next
                    nearest = target.hit
                }
            }
            return nearest
        }
        if (categoryHits.isEmpty()) return null
        if (barsChooseRightAtBoundary) {
            val category = point.x.toDouble() / plot.width * categoryHits.size
            return categoryHits[floor(category).toInt().coerceIn(categoryHits.indices)]
        }
        // A line or an area: the category whose point is nearest, the left one half way between two.
        var nearest = 0
        for (index in xTicks.indices) {
            if (abs(xTicks[index].position - point.x) < abs(xTicks[nearest].position - point.x)) nearest = index
        }
        return categoryHits[nearest.coerceIn(categoryHits.indices)]
    }
}

/**
 * Lays out a chart inside a plot of the given width and height, with origin at its top left.
 * Axis labels and legends sit outside that plot. Pass current legend state in [hidden].
 * Use the same measurement units for [width], [height], and subsequent hit tests. [slot] is the width
 * one category is given when the plot scrolls: a line or an area keeps half of it clear at each end, as
 * upstream's charts do (default: the plot shared evenly between the categories).
 */
internal fun ChartData.geometry(width: Float, height: Float, hidden: Set<String> = emptySet(), slot: Float? = null): ChartGeometry {
    val plot = ChartPlot(width.takeIf { it.isFinite() && it > 0 } ?: 0f,
        height.takeIf { it.isFinite() && it > 0 } ?: 0f)
    return if (kind.isPolar) polarGeometry(plot, hidden) else cartesianGeometry(plot, hidden, slot)
}

private data class StackBand(val row: Int, val series: Int, val bottom: Double, val top: Double)

private fun ChartData.cartesianGeometry(plot: ChartPlot, hidden: Set<String>, given: Float?): CartesianGeometry {
    val lastIndices = seriesKeys.withIndex().associate { (index, key) -> key to index }
    val legend = seriesKeys.mapIndexed { index, key ->
        ChartLegendEntry(key, key, paletteIndex(
            if (kind == ChartKind.scatter) lastIndices.getValue(key) else index, paletteSize, seriesKeys.size),
            key in hidden)
    }
    if (kind == ChartKind.scatter) return scatterGeometry(plot, legend, lastIndices)
    val visible = legend.indices.filter { !legend[it].hidden }
    val categoryIndex = categories.withIndex().associate { (index, key) -> key to index }
    val slot = plot.width.toDouble() / maxOf(1, categories.size)
    val unit = chartUnit(rows.maxOfOrNull { row -> row.values.maxOfOrNull { abs(it) } ?: 0.0 } ?: 0.0)
    val bands = rows.flatMapIndexed { rowIndex, row ->
        var positive = 0.0
        var negative = 0.0
        visible.map { series ->
            val value = row.values[series] / unit
            when {
                !stacked -> StackBand(rowIndex, series, 0.0, value)
                kind == ChartKind.bar && value < 0 -> {
                    val start = negative
                    negative += value
                    StackBand(rowIndex, series, negative, start)
                }
                else -> {
                    val start = positive
                    positive += value
                    StackBand(rowIndex, series, start, positive)
                }
            }
        }
    }
    val scale = scaleInUnits(
        bands.minOfOrNull { minOf(0.0, it.bottom, it.top) } ?: 0.0,
        bands.maxOfOrNull { maxOf(0.0, it.bottom, it.top) } ?: 0.0, unit, yTickCount(plot.height))
    fun y(value: Double): Float = ((1 - scale.fractionInUnits(value)) * plot.height).toFloat()
    // Bars sit in equal bands across the plot. The points of a line or an area run from half a
    // category in from the left edge to half a category in from the right one.
    val edge = if (kind == ChartKind.bar) slot / 2
        else (given?.toDouble()?.takeIf { it.isFinite() && it > 0 } ?: slot).coerceAtMost(plot.width.toDouble()) / 2
    val pitch = if (kind == ChartKind.bar || categories.size < 2) slot else (plot.width - 2 * edge) / (categories.size - 1)
    fun center(index: Int): Double = when {
        kind == ChartKind.bar -> (index + 0.5) * slot
        categories.size < 2 -> plot.width / 2.0
        else -> edge + index * pitch
    }
    val centers = rows.map { center(categoryIndex.getValue(it.label)) }
    val bySeries = bands.groupBy { it.series }
    val ranks = visible.withIndex().associate { (rank, series) -> series to rank }
    val orderedBars = if (stacked) visible.flatMap { bySeries[it].orEmpty() } else bands
    // A stack is rounded at its outer ends only: the last drawn segment above zero and the last below.
    val drawn = bands.filter { it.top != it.bottom }
    fun outer(band: StackBand): Boolean = !stacked || drawn.none {
        it.row == band.row && if (band.bottom >= 0 && band.top > 0) it.top > band.top else it.bottom < band.bottom
    }
    val bars = if (kind == ChartKind.bar) orderedBars.filter { it.top != it.bottom }.map { band ->
        // A category's band is 0.8 of its share of the plot. Grouped bars split it evenly, a twentieth
        // of a bar apart, and no bar is wider than 16.
        val groups = if (stacked) 1 else visible.size
        val spacing = if (stacked) slot * 0.8 else slot * 0.8 / (groups + 0.05)
        val width = minOf(16.0, if (stacked) spacing else spacing * 0.95)
        val shift = if (stacked) 0.0 else (ranks.getValue(band.series) - (groups - 1) / 2.0) * spacing
        val left = centers[band.row] + shift - width / 2
        val y0 = y(band.bottom)
        val y1 = y(band.top)
        ChartBar(ChartRect(left.toFloat(), minOf(y0, y1), (left + width).toFloat(), maxOf(y0, y1)),
            legend[band.series].colorIndex, band.row, band.series, band.bottom * unit, band.top * unit,
            if (!outer(band)) 0 else if (minOf(band.bottom, band.top) < 0) -1 else 1)
    } else emptyList()
    val curves = if (kind == ChartKind.line || kind == ChartKind.area) visible.map { series ->
        val samples = bySeries[series].orEmpty()
        ChartCurve(series, legend[series].colorIndex,
            samples.map { ChartPoint(centers[it.row].toFloat(), y(it.top)) },
            if (kind == ChartKind.area) samples.map { ChartPoint(centers[it.row].toFloat(), y(it.bottom)) } else emptyList())
    } else emptyList()
    val labels = categories.mapIndexed { index, label -> ChartTick(center(index).toFloat(), label) }
    val hits = rows.withIndex().distinctBy { it.value.label }.map { (index, row) ->
        val tooltip = (listOf(row.label) + visible.map { "${seriesKeys[it]}: ${jsText(row.values[it])}" }).joinToString("\n")
        ChartHit(index, null, tooltip, row.label,
            visible.map { ChartHitItem(seriesKeys[it], formatChartValue(row.values[it]), legend[it].colorIndex) })
    }
    return CartesianGeometry(plot, legend, labels, scale.ticks(plot.height, invert = true), scale, null,
        bars, curves, emptyList(), hits, emptyList(), kind == ChartKind.bar)
}

private fun ChartData.scatterGeometry(
    plot: ChartPlot,
    legend: List<ChartLegendEntry>,
    lastIndices: Map<String, Int>,
): CartesianGeometry {
    val finite = rows.withIndex().filter { it.value.x.isFinite() }
    val visible = legend.indices.filter { !legend[it].hidden }.distinctBy { seriesKeys[it] }
    val fallback = seriesKeys.isEmpty() || finite.isEmpty() || rows.any { it.x == Double.NEGATIVE_INFINITY }
    val xCount = xTickCount(plot.width)
    val yCount = yTickCount(plot.height)
    val xScale = if (fallback) niceChartScale(0.0, 100.0, xCount)
        else niceChartScale(finite.minOf { it.value.x }, finite.maxOf { it.value.x }, xCount)
    val yScale = if (fallback) niceChartScale(0.0, 100.0, yCount) else niceChartScale(
        rows.minOf { it.values.min() }, rows.maxOf { it.values.max() }, yCount)
    val targets = visible.flatMap { series ->
        finite.map { (index, row) ->
            val value = row.values[series]
            val point = ChartPoint((xScale.fraction(row.x) * plot.width).toFloat(),
                ((1 - yScale.fraction(value)) * plot.height).toFloat())
            val color = legend[series].colorIndex
            ChartDot(point, color, ChartHit(index, series,
                "${seriesKeys[series]}\nX: ${jsText(row.x)}\nY: ${jsText(value)}", seriesKeys[series],
                listOf(ChartHitItem("X", formatChartValue(row.x), color), ChartHitItem("Y", formatChartValue(value), color))))
        }
    }
    // Hover uses the first dataset at coincident points. Paint uses the last dataset.
    val paintOrder = compareBy<ChartDot>({ lastIndices.getValue(seriesKeys[checkNotNull(it.hit.seriesIndex)]) }, { it.hit.rowIndex })
    val painted = targets.sortedWith(paintOrder).associateBy { dot ->
        val row = rows[dot.hit.rowIndex]
        row.x + 0.0 to row.values[checkNotNull(dot.hit.seriesIndex)]
    }.values.sortedWith(paintOrder)
    return CartesianGeometry(plot, legend, xScale.ticks(plot.width), yScale.ticks(plot.height, invert = true),
        yScale, xScale, emptyList(), emptyList(), painted, emptyList(), targets, false)
}

/**
 * The slope of a smooth curve at each of [points], for a cubic through them that never overshoots a
 * point between its neighbours (a monotone cubic in x, the curve of upstream's line and area charts).
 * A segment from point i to i + 1 has its control points a third of the way along x, on these slopes.
 */
internal fun monotoneSlopes(points: List<ChartPoint>): FloatArray {
    val n = points.size
    val slopes = FloatArray(n)
    if (n < 3) {
        if (n == 2 && points[1].x != points[0].x) slopes.fill((points[1].y - points[0].y) / (points[1].x - points[0].x))
        return slopes
    }
    fun secant(i: Int): Float {
        val h = points[i + 1].x - points[i].x
        return if (h == 0f) 0f else (points[i + 1].y - points[i].y) / h
    }
    for (i in 1 until n - 1) {
        val h0 = points[i].x - points[i - 1].x
        val h1 = points[i + 1].x - points[i].x
        val s0 = secant(i - 1)
        val s1 = secant(i)
        val p = if (h0 + h1 == 0f) 0f else (s0 * h1 + s1 * h0) / (h0 + h1)
        slopes[i] = (sign(s0) + sign(s1)) * minOf(abs(s0), abs(s1), 0.5f * abs(p))
    }
    slopes[0] = (3 * secant(0) - slopes[1]) / 2
    slopes[n - 1] = (3 * secant(n - 2) - slopes[n - 2]) / 2
    return slopes
}

/** Maps a displayed series to the wrapper's repeated six-color palette. */
internal fun paletteIndex(index: Int, paletteSize: Int, itemCount: Int): Int {
    val middle = paletteSize / 2
    val distributed = when (itemCount) {
        1 -> middle
        2 -> if (index == 0) maxOf(0, middle - 1) else minOf(paletteSize - 1, middle + 1)
        else -> middle + index - (itemCount - 1) / 2
    }
    val rotation = if (paletteSize > 2 && paletteSize % 2 == 0) 1 else 0
    return Math.floorMod(distributed - rotation, paletteSize) % 6
}
