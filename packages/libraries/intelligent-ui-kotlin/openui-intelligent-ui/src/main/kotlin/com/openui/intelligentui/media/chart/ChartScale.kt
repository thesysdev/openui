package com.openui.intelligentui.media.chart

import com.openui.intelligentui.functions.jsText
import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sqrt

internal data class ChartTick(val position: Float, val label: String, val value: Double? = null)

/** A numeric axis in normalized units. Use [fraction] with original numeric values. */
internal data class ChartScale(
    val minimum: Double,
    val maximum: Double,
    val tickValues: List<Double>,
    private val low: Double,
    private val high: Double,
    private val unit: Double,
) {
    fun fraction(value: Double): Double = fractionInUnits(value / unit)

    internal fun fractionInUnits(value: Double): Double = (value - low) / (high - low)

    /** Maps ticks to pixels, with zero at the top or left. */
    fun ticks(length: Float, invert: Boolean = false): List<ChartTick> = tickValues.map {
        val fraction = fraction(it)
        val label = if (abs(it) < 1) jsText(it) else formatChartValue(it)
        ChartTick(((if (invert) 1 - fraction else fraction) * length).toFloat(), label, it)
    }
}

/**
 * A numeric axis as upstream's charts build one (d3's linear scale): the domain is widened to a round
 * step of about a tenth of its span, and ticks sit at multiples of 1, 2 or 5 times a power of ten,
 * about [tickCount] of them. The domain's end is therefore not always a tick.
 */
internal fun niceChartScale(minimum: Double, maximum: Double, tickCount: Int = 6): ChartScale {
    val unit = chartUnit(maxOf(abs(minimum), abs(maximum)))
    return scaleInUnits(minimum / unit, maximum / unit, unit, tickCount)
}

/** About one y tick for every 40 units of plot height, and one x tick for every 60 of width, as upstream. */
internal fun yTickCount(height: Float): Int = maxOf(2, (height / 40).toInt())
internal fun xTickCount(width: Float): Int = maxOf(2, (width / 60).toInt())

internal fun chartUnit(peak: Double): Double = when {
    !peak.isFinite() || peak == 0.0 || peak in 1e-100..1e100 -> 1.0
    else -> 10.0.pow(floor(log10(peak)).coerceAtLeast(-323.0))
}

/** The step between about [count] ticks over [span]: 1, 2, 5 or 10 times a power of ten. */
private fun tickStep(span: Double, count: Int): Double {
    val rough = span / maxOf(1, count)
    val power = 10.0.pow(floor(log10(rough)))
    val error = rough / power
    return power * when {
        error >= sqrt(50.0) -> 10
        error >= sqrt(10.0) -> 5
        error >= sqrt(2.0) -> 2
        else -> 1
    }
}

internal fun scaleInUnits(minimum: Double, maximum: Double, unit: Double, count: Int = 6): ChartScale {
    var low = minimum.takeIf { it.isFinite() } ?: 0.0
    var high = maximum.takeIf { it.isFinite() } ?: 100.0
    if (low >= high) {
        val margin = if (low == 0.0) 1.0 else abs(low) / 10
        low -= margin
        high = low + 2 * margin
    }
    val exact = ChartScale(low * unit, high * unit, listOf(low * unit, high * unit), low, high, unit)
    // Widen the domain to a round step, again until the step no longer changes.
    var previous = 0.0
    for (pass in 0 until 10) {
        val step = tickStep(high - low, 10)
        if (!step.isFinite() || step <= 0) return exact
        if (step == previous) break
        low = floor(low / step) * step
        high = ceil(high / step) * step
        previous = step
    }
    val step = tickStep(high - low, count.coerceIn(2, 20))
    val first = ceil(low / step - 1e-9)
    val last = floor(high / step + 1e-9)
    if (!step.isFinite() || step <= 0 || !low.isFinite() || !high.isFinite() || abs(first) >= 1e15 || abs(last) >= 1e15) return exact
    val ticks = (first.toLong()..last.toLong()).mapNotNull { index ->
        val value = index * step * unit
        if (!value.isFinite()) null
        else BigDecimal.valueOf(value).round(MathContext(15)).toDouble()
            .takeIf { it.isFinite() } ?: value
    }.distinct()
    return ChartScale(low * unit, high * unit, ticks, low, high, unit)
}

/** Formats a value, or a fractional share for percent. Locale applies to noncompact numbers. */
internal fun formatChartValue(
    value: Double,
    format: ChartFormat = ChartFormat.number,
    locale: Locale = Locale.US,
): String {
    if (format == ChartFormat.percent) {
        val percent = value * 100
        if (!percent.isFinite() || abs(percent) >= 1e21) return jsText(percent) + "%"
        val rounded = BigDecimal(if (percent == 0.0) 0.0 else percent).setScale(1, RoundingMode.HALF_UP)
        return (if (percent < 0 && rounded.signum() == 0) "-" else "") + rounded.toPlainString() + "%"
    }
    val magnitude = abs(value)
    if (magnitude >= 100_000 && magnitude.isFinite()) {
        val exponent = (floor(log10(magnitude)).toInt() / 3).coerceIn(1, 4)
        val scaled = magnitude / 1_000.0.pow(exponent)
        val compact = if (scaled > Double.MAX_VALUE / 10) scaled else floor(scaled * 10) / 10
        return (if (value < 0) "-" else "") + jsText(compact) + "KMBT"[exponent - 1]
    }
    val formatter = DecimalFormat("#,##0.###", DecimalFormatSymbols(locale))
    return if (value.isFinite()) {
        formatter.format(BigDecimal.valueOf(value).setScale(3, RoundingMode.HALF_UP))
    } else formatter.format(value)
}
