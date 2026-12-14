// Numbers: maths, money and units. Upstream's lib/functions/numbers.ts, in its order.
package com.openui.intelligentui.functions

import com.openui.annotations.OpenUIFunction
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/** base raised to exponent */
@OpenUIFunction
internal fun pow(base: Double, exponent: Double): Double = finite(jsPow(base, exponent))

/** Square root; null for a negative number */
@OpenUIFunction
internal fun sqrt(number: Double): Double? =
    // A negative number is an expected input, not an error: null without a throw.
    if (number < 0) null else finite(kotlin.math.sqrt(number))

/** Random number from min to max (integer true: a whole number, max included); draws anew each time, so call it inside @Set */
@OpenUIFunction
internal fun random(min: Double, max: Double, integer: Boolean? = null): Double {
    val lo = minOf(min, max)
    val hi = maxOf(min, max)
    if (integer != true) return lo + draw() * (hi - lo)
    val first = ceil(lo)
    val last = floor(hi)
    if (first > last) throw FunctionError("no whole number between min and max")
    return first + floor(draw() * (last - first + 1))
}

/** number kept between min and max */
@OpenUIFunction
internal fun clamp(number: Double, min: Double, max: Double): Double =
    finite(minOf(maxOf(number, minOf(min, max)), maxOf(min, max)))

/** part / total * 100, e.g. @Percent(3, 4) is 75; 0 when total is 0 */
@OpenUIFunction
internal fun percent(part: Double, total: Double): Double = if (total == 0.0) 0.0 else finite(part / total * 100)

/** The value a fraction t of the way from a to b */
@OpenUIFunction
internal fun lerp(a: Double, b: Double, t: Double): Double = finite(a + (b - a) * t)

/** Splits total in proportion to weights, rounded to decimals (default 2), so the parts add up to exactly total, e.g. @Allocate(100, [1, 1, 1]) is [33.34, 33.33, 33.33] */
@OpenUIFunction
internal fun allocate(total: Double, weights: List<Double>, decimals: Double? = null): List<Double> {
    if (weights.isEmpty() || weights.any { !it.isFinite() || it < 0 }) throw FunctionError("weights must be zero or more")
    val sum = weights.sum()
    // All-zero weights (a day with nothing to split across) give all zeros.
    if (sum == 0.0) return weights.map { 0.0 }
    // Whole units (cents for 2 decimals); the leftover units go to the largest remainders, ties in
    // input order. A NaN leftover never stops upstream's loop, so every part gains one then.
    val scale = jsPow(10.0, minOf(6.0, maxOf(0.0, jsRound(decimals ?: 2.0))))
    val units = jsRound(abs(total) * scale)
    val exact = weights.map { units * it / sum }
    val parts = exact.map(::floor).toMutableList()
    var left = units - parts.sum()
    val order = jsSort(exact.indices.toList()) { a, b ->
        val byRest = (exact[b] - floor(exact[b])) - (exact[a] - floor(exact[a]))
        if (byRest != 0.0 && !byRest.isNaN()) byRest else (a - b).toDouble()
    }
    for (i in order) {
        if (left <= 0) break
        parts[i] += 1
        left -= 1
    }
    return parts.map { (if (total < 0) -it else it) / scale }
}

/** Payment per period that repays principal over periods at rate percent per period, e.g. a 30-year loan at 6% a year: @Payment(300000, 6 / 12, 360) */
@OpenUIFunction
internal fun payment(principal: Double, rate: Double, periods: Double): Double {
    if (!(periods > 0)) throw FunctionError("periods must be positive")
    val r = rate / 100
    return finite(if (r == 0.0) principal / periods else principal * r / (1 - jsPow(1 + r, -periods)))
}

/** value from one unit to another: mm cm m km in ft yd mi; mg g kg oz lb st; ml l tsp tbsp floz cup pt qt gal (US); m/s km/h mph kn; m2 km2 ft2 ha acre; c f k */
@OpenUIFunction
internal fun convert(value: Double, from: String, to: String): Double {
    val a = from.jsTrim().lowercase()
    val b = to.jsTrim().lowercase()
    if (a in TEMPERATURES && b in TEMPERATURES) {
        val celsius = when (a) { "f" -> (value - 32) * 5 / 9; "k" -> value - 273.15; else -> value }
        return finite(when (b) { "f" -> celsius * 9 / 5 + 32; "k" -> celsius + 273.15; else -> celsius })
    }
    // Upstream's table is a plain object: these two keys resolve on Object.prototype, both with an
    // undefined kind and factor, so converting between them reaches finite(NaN).
    if (a in INHERITED_KEYS && b in INHERITED_KEYS) return finite(Double.NaN)
    val source = UNITS[a]
    val target = UNITS[b]
    if (source == null || target == null || source.kind != target.kind) throw FunctionError("cannot convert $from to $to")
    return finite(value * source.factor / target.factor)
}

// ---- Shared by the number functions ----

/** A draw from the function environment, checked to be in [0, 1). */
internal fun draw(): Double {
    val value = FunctionEnvironment.current().random()
    if (!(value >= 0.0 && value < 1.0)) throw FunctionError("random draw must be in [0, 1)")
    return value
}

private enum class UnitKind { Length, Mass, Volume, Speed, Area }

private class UnitFactor(val kind: UnitKind, val factor: Double)

private val TEMPERATURES = setOf("c", "f", "k")
private val INHERITED_KEYS = setOf("constructor", "__proto__")

/** Units per kind, as the factor to the kind's base unit (m, kg, l, m/s, m2). */
private val UNITS: Map<String, UnitFactor> = buildMap {
    fun add(kind: UnitKind, vararg units: Pair<String, Double>) = units.forEach { (name, factor) -> put(name, UnitFactor(kind, factor)) }
    add(UnitKind.Length, "mm" to 0.001, "cm" to 0.01, "m" to 1.0, "km" to 1000.0, "in" to 0.0254, "ft" to 0.3048, "yd" to 0.9144, "mi" to 1609.344)
    add(UnitKind.Mass, "mg" to 1e-6, "g" to 0.001, "kg" to 1.0, "oz" to 0.028349523125, "lb" to 0.45359237, "st" to 6.35029318)
    add(
        UnitKind.Volume, "ml" to 0.001, "l" to 1.0, "tsp" to 0.00492892159375, "tbsp" to 0.0147867647812, "floz" to 0.0295735295625,
        "cup" to 0.2365882365, "pt" to 0.473176473, "qt" to 0.946352946, "gal" to 3.785411784,
    )
    add(UnitKind.Speed, "m/s" to 1.0, "km/h" to 1 / 3.6, "mph" to 0.44704, "kn" to 0.514444)
    add(UnitKind.Area, "m2" to 1.0, "km2" to 1e6, "ft2" to 0.09290304, "ha" to 10000.0, "acre" to 4046.8564224)
}

/**
 * `Array.prototype.sort(comparator)` as JavaScriptCore runs it: a bottom-up merge sort that takes
 * the right item only when `comparator(right, left) < 0`. A comparator that gives NaN is then still
 * harmless and ordered as Bun orders it, where a Kotlin sort could throw on the broken contract.
 */
internal fun <T> jsSort(values: List<T>, comparator: (T, T) -> Double): List<T> {
    if (values.size < 2) return values
    var source = values.toMutableList()
    var target = values.toMutableList()
    var width = 1
    while (width < values.size) {
        var start = 0
        while (start < values.size) {
            var left = start
            val leftEnd = minOf(left + width, values.size)
            var right = leftEnd
            val rightEnd = minOf(right + width, values.size)
            for (index in start until rightEnd) {
                if (right < rightEnd && (left >= leftEnd || comparator(source[right], source[left]) < 0)) {
                    target[index] = source[right++]
                } else {
                    target[index] = source[left++]
                }
            }
            start += 2 * width
        }
        source = target.also { target = source }
        width *= 2
    }
    return source
}
