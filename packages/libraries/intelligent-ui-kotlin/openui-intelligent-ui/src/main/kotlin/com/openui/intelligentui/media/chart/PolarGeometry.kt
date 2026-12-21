package com.openui.intelligentui.media.chart

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

private const val turn = 2 * PI

/** Angles are radians clockwise from twelve o'clock. A zero-width inner arc closes to a point. */
internal data class ChartArc(val start: Double, val sweep: Double) {
    /** Clockwise angle from three o'clock, for a Canvas arc. */
    val startDegrees: Float get() = (start * 180 / PI - 90).toFloat()
    val sweepDegrees: Float get() = (sweep * 180 / PI).toFloat()
}

internal data class ChartSector(
    val colorIndex: Int,
    val arc: ChartArc,
    val outerArc: ChartArc,
    val innerArc: ChartArc,
    /** Offset to apply when the slice is highlighted. */
    val hoverOffset: ChartPoint,
    val hit: ChartHit,
)

/** Draw each sector along its outer arc, then along its inner arc in reverse and close. */
internal data class PolarGeometry(
    val center: ChartPoint,
    val outerRadius: Float,
    val innerRadius: Float,
    val sectors: List<ChartSector>,
    override val legend: List<ChartLegendEntry>,
    private val inset: Double,
    /** A donut's coloured band runs from here to [outerRadius], over muted sectors; 0 for a pie. */
    val bandRadius: Float = 0f,
) : ChartGeometry {
    override fun hit(point: ChartPoint): ChartHit? {
        val x = point.x.toDouble() - center.x
        val y = point.y.toDouble() - center.y
        val radius = hypot(x, y)
        if (radius !in innerRadius.toDouble()..outerRadius.toDouble() || outerRadius <= 0) return null
        if (radius == 0.0) return sectors.lastOrNull()?.hit
        val bearing = atan2(x, -y)
        val angle = if (bearing < 0) bearing + turn else bearing
        val index = sectors.binarySearch { sector ->
            when {
                angle < sector.arc.start -> 1
                angle >= sector.arc.start + sector.arc.sweep -> -1
                else -> 0
            }
        }
        val sector = sectors.getOrNull(index) ?: return null
        if (sector.arc.sweep >= turn - 1e-12) return sector.hit
        val middle = sector.arc.start + sector.arc.sweep / 2
        val delta = kotlin.math.abs(angle - middle)
        if (innerRadius > 0 && sector.innerArc.sweep == 0.0) {
            // The trimmed outer edge joins the inner circle at the sector midpoint.
            val half = sector.outerArc.sweep / 2
            val edgeX = outerRadius * sin(half)
            val edgeY = outerRadius * cos(half) - innerRadius
            return sector.hit.takeIf { edgeX * (radius * cos(delta) - innerRadius) >= edgeY * radius * sin(delta) }
        }
        val edge = minOf(sector.arc.sweep / 2 - delta, PI / 2)
        return sector.hit.takeIf { sin(edge) * radius >= inset }
    }
}

internal fun ChartData.polarGeometry(plot: ChartPlot, hidden: Set<String>): PolarGeometry {
    val visible = slices.filter { it.label !in hidden }
    val total = visible.sumOf { it.value }
    val legend = slices.mapIndexed { index, slice ->
        ChartLegendEntry(slice.label, slice.label.split(' ', '\t', '\r', '\n').filter { it.isNotEmpty() }.joinToString(" "),
            index % 6, slice.label in hidden,
            formatChartValue(if (total > 0) slice.value / total else 0.0, ChartFormat.percent))
    }
    val outer = minOf(plot.width, plot.height) * 0.45f
    // A donut is a thin band in the slice colours (the outer tenth) over muted sectors, with a small hole.
    val band = if (kind == ChartKind.donut) outer * 0.9f else 0f
    val inner = band * 0.28f
    val pad = if (kind == ChartKind.donut && visible.isNotEmpty()) minOf(turn / visible.size, PI / 360) else 0.0
    val inset = sin(pad / 2) * outer
    val positiveTotal = visible.sumOf { maxOf(0.0, it.value) }
    val available = maxOf(0.0, turn - pad * visible.size)
    val colors = slices.mapIndexed { index, slice -> slice.rowIndex to index % 6 }.toMap()
    var start = 0.0
    val sectors = if (positiveTotal <= 0 || !positiveTotal.isFinite() || outer <= 0) emptyList() else visible.mapNotNull { slice ->
        val paint = maxOf(0.0, slice.value) / positiveTotal * available
        val end = minOf(turn, start + paint + pad)
        val arc = ChartArc(start, end - start)
        start = end
        if (paint <= 1e-12) return@mapNotNull null
        val half = arc.sweep / 2
        val middle = arc.start + half
        val fullCircle = arc.sweep >= turn - 1e-12
        val outerTrim = if (fullCircle) 0.0 else asin((inset / outer).coerceIn(0.0, 1.0))
        if (half <= outerTrim) return@mapNotNull null
        val innerTrim = when {
            fullCircle -> 0.0
            inner == 0f -> half
            else -> minOf(half, asin((inset / inner).coerceIn(0.0, 1.0)))
        }
        val value = when {
            format == ChartFormat.number -> formatChartValue(slice.value)
            total == 0.0 -> "0%"
            else -> formatChartValue(slice.value / total, ChartFormat.percent)
        }
        ChartSector(colors.getValue(slice.rowIndex), arc,
            ChartArc(arc.start + outerTrim, 2 * (half - outerTrim)),
            ChartArc(arc.start + innerTrim, 2 * (half - innerTrim)),
            if (fullCircle) ChartPoint(0f, 0f) else ChartPoint((sin(middle) * 8).toFloat(), (-cos(middle) * 8).toFloat()),
            ChartHit(slice.rowIndex, 0, "${slice.label}\n$value", slice.label,
                listOf(ChartHitItem(seriesKeys.firstOrNull().orEmpty().ifEmpty { "value" }, value, colors.getValue(slice.rowIndex)))))
    }
    return PolarGeometry(ChartPoint(plot.width / 2, plot.height / 2), outer, inner, sectors, legend, inset, band)
}
