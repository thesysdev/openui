// What upstream's lib/functions/helpers.ts shares, and the JavaScript behaviour the functions depend
// on (String(x), Number(x), Math.round, Math.pow, toFixed, String.prototype.trim, Intl's en-US
// numbers), written on the runtime's own values: an OpenUIValue holds lang-core's values (UTF-16
// strings, -0, NaN), so the functions read and build those directly.
package com.openui.intelligentui.functions

import com.openui.lang.OpenUIArray
import com.openui.intelligentui.JsWhitespace
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import java.math.BigDecimal
import java.math.BigInteger
import java.math.MathContext
import java.math.RoundingMode
import kotlin.math.abs
import kotlin.math.floor

/** helpers.ts `MAX_ITEMS`. */
internal const val MAX_ITEMS: Int = 10_000

/**
 * Upstream's `throw new Error(message)`. The runtime turns it into a null result and reports
 * `@Name threw: <message>`, exactly as upstream's runtime does; the functions throw nothing else.
 */
internal class FunctionError(message: String) : Exception(message)

internal fun tooMany(what: String = "items"): Nothing = throw FunctionError("more than $MAX_ITEMS $what")

/** Throws unless [count] items plus [adding] stay within [MAX_ITEMS]. */
internal fun checkLength(count: Int, adding: Int) {
    if (count > MAX_ITEMS - adding) tooMany()
}

// ---- JavaScript numbers ----

/** `String(n)`: shortest round-trip digits, fixed notation from 1e-6 up to 1e21. */
internal fun jsText(n: Double): String = OpenUIValue.of(n).toJsString()

/** True for a negative number and for -0. */
internal fun Double.isSignMinus(): Boolean = java.lang.Double.doubleToRawLongBits(this) < 0

/** `Math.round`: the nearest integer, halves toward +∞ (-2.5 gives -2; -0.4 gives -0). */
internal fun jsRound(x: Double): Double {
    if (!x.isFinite()) return x
    val down = floor(x)
    val rounded = if (x - down >= 0.5) down + 1 else down
    return if (rounded == 0.0 && x.isSignMinus()) -0.0 else rounded
}

/** helpers.ts `finite`: a finite number or a throw. */
internal fun finite(value: Double): Double {
    if (!value.isFinite()) throw FunctionError("result is not a finite number")
    return value
}

/**
 * `Math.pow` as Bun computes it: square roots for the half powers, repeated squaring for the
 * integral exponents from 0 through 1000, and the C library's `pow` otherwise, which rounds an
 * integral power correctly where the JVM's may be an ulp off (computed exactly here instead).
 */
internal fun jsPow(base: Double, exponent: Double): Double {
    if (exponent == 0.5) return if (base == 0.0) 0.0 else kotlin.math.sqrt(base)
    if (exponent == -0.5) return if (base == 0.0) Double.POSITIVE_INFINITY else 1 / kotlin.math.sqrt(base)
    if (exponent !in 0.0..1000.0 || exponent != floor(exponent)) {
        // Past ±10^400 the result is 0 or ±Infinity, which Math.pow gets right.
        val exact = exponent == floor(exponent) && abs(exponent) < 1e8 && base != 0.0 && base.isFinite() && abs(exponent * kotlin.math.log10(abs(base))) < 400
        if (!exact) return Math.pow(base, exponent)
        return BigDecimal(base).pow(exponent.toInt(), MathContext(40)).toDouble()
    }
    var n = exponent.toInt()
    var factor = base
    var product = 1.0
    while (n > 0) {
        if (n and 1 != 0) product *= factor
        n = n shr 1
        factor *= factor
    }
    return product
}

/** `Number(x.toPrecision(12))`: the exact binary value rounded once, a decimal tie away from zero. */
internal fun precision12(value: Double): Double {
    if (value == 0.0 || !value.isFinite()) return value
    val rounded = BigDecimal(abs(value)).round(MathContext(12, RoundingMode.HALF_UP)).toDouble()
    return if (value < 0) -rounded else rounded
}

/** `Number(n.toFixed(places))`: the exact binary value rounded once, a decimal tie away from zero. */
internal fun fixed(n: Double, places: Int): Double {
    if (!n.isFinite() || n == 0.0 || abs(n) >= 1e21) return n
    val rounded = BigDecimal(abs(n)).setScale(places, RoundingMode.HALF_UP).toDouble()
    return if (n < 0) -rounded else rounded
}

// ---- JavaScript strings ----

/** `String.prototype.trim`. */
internal fun String.jsTrim(): String = JsWhitespace.trim(this)

/** A string, number, boolean or null: not a container (array, object, component, plan). */
internal fun OpenUIValue.isPrimitive(): Boolean =
    isNull || stringOrNull() != null || numberOrNull() != null || boolOrNull() != null

/**
 * `String(value)`. An array joins its items with "," (null as ""); an object is "[object Object]",
 * or the TypeError JavaScript throws when its own `toString` is not a function.
 */
internal fun jsString(value: OpenUIValue): String =
    if (value.isNull) "null" else StringBuilder().also { appendJsString(value, it) }.toString()

private fun appendJsString(value: OpenUIValue, out: StringBuilder) {
    when {
        value.isNull -> Unit
        value is OpenUIArray -> value.items.forEachIndexed { i, item ->
            if (i > 0) out.append(',')
            appendJsString(item, out)
        }
        value is OpenUIObject -> {
            if (value["toString"] != null) throw FunctionError("No default value")
            out.append("[object Object]")
        }
        else -> out.append(value.stringOrNull() ?: value.toJsString())
    }
}

/** `String(value)` for a null, boolean, number or string; null for a container. */
internal fun primitiveText(value: OpenUIValue): String? = when {
    value.isNull -> "null"
    value.stringOrNull() != null -> value.stringOrNull()
    value.isPrimitive() -> value.toJsString()
    else -> null
}

// ---- helpers.ts ----

/** helpers.ts `toNum`: a finite number, or a non-blank string `Number()` reads as one. */
internal fun toNum(value: OpenUIValue?): Double? {
    if (value == null) return null
    value.numberOrNull()?.let { return it.takeIf(Double::isFinite) }
    return value.stringOrNull()?.let { numberOfText(it.jsTrim()) }
}

/** `Number(text)` for trimmed text; null when it is not a finite number. */
private fun numberOfText(text: String): Double? {
    if (text.isEmpty() || text.any { it.code >= 128 }) return null
    if (text.length >= 2 && text[0] == '0') {
        val radix = when (text[1]) {
            'x', 'X' -> 16
            'o', 'O' -> 8
            'b', 'B' -> 2
            else -> 0
        }
        if (radix > 0) {
            val digits = text.substring(2)
            if (digits.isEmpty() || digits.any { Character.digit(it, radix) < 0 }) return null
            // BigInteger rounds to the nearest double, ties to even, as Number() does.
            return BigInteger(digits, radix).toDouble().takeIf(Double::isFinite)
        }
    }
    if (!text.all { it in '0'..'9' || it == '+' || it == '-' || it == '.' || it == 'e' || it == 'E' }) return null
    return text.toDoubleOrNull()?.takeIf(Double::isFinite)
}

/**
 * A comparison key for helpers.ts `same`: equal keys exactly when `same` is true. Strings keep
 * their text, a number shares the key of its text (1 matches "1"), and an object's key order does
 * not matter.
 */
internal fun sameKey(value: OpenUIValue): String = StringBuilder().also { appendKey(value, it) }.toString()

private fun appendKey(value: OpenUIValue, out: StringBuilder) {
    fun text(s: String) {
        out.append(s.length).append(':').append(s)
    }
    when {
        value.isNull -> out.append('n')
        value.boolOrNull() != null -> out.append(if (value.boolOrNull() == true) 't' else 'f')
        value.numberOrNull() != null -> text(jsText(value.numberOrNull() ?: 0.0))
        value.stringOrNull() != null -> text(value.stringOrNull() ?: "")
        value is OpenUIArray -> {
            out.append('[').append(value.size).append(':')
            value.items.forEach { appendKey(it, out) }
        }
        value is OpenUIObject -> {
            out.append('{').append(value.size).append(':')
            for (key in value.keys.sorted()) {
                text(key)
                appendKey(value[key] ?: OpenUIValue.NULL, out)
            }
        }
        // A component or a plan: equal only to the same data.
        else -> out.append('e').also { text(value.toJson()) }
    }
}

/** helpers.ts `same(a, b)`. */
internal fun same(a: OpenUIValue, b: OpenUIValue): Boolean = sameKey(a) == sameKey(b)

/**
 * helpers.ts `read(item, field)` with the path split once: "" is the item itself; null is
 * `undefined`. Reads stop at primitives; arrays have their `length` and indexes; `__proto__` reads
 * the prototype objects JavaScript has there. With [methods], a last segment naming an inherited
 * method reads that method's source text, as `String(fn)` writes it (what @Join and the grouping
 * functions see); an equality test never matches a method, so it reads nothing there.
 */
internal class FieldReader(field: String, methods: Boolean = false) {
    private val path: List<String>? = if (field.isEmpty()) null else field.split('.')
    private val objectMethod = if (methods) path?.last()?.let { methodText(it, array = false) } else null
    private val arrayMethod = if (methods) path?.last()?.let { methodText(it, array = true) } else null

    fun read(item: OpenUIValue): OpenUIValue? {
        val path = path ?: return item
        var value = item
        var prototype = false
        for ((offset, name) in path.withIndex()) {
            val last = offset == path.size - 1
            when (value) {
                is OpenUIArray -> {
                    val index = name.toIntOrNull()?.takeIf { it >= 0 && it.toString() == name }
                    value = when {
                        name == "length" -> OpenUIValue.of(value.size.toDouble())
                        name == "__proto__" -> {
                            // Array.prototype is itself an empty array; its prototype is Object.prototype.
                            value = if (prototype) OpenUIObject.Empty else OpenUIArray(emptyList())
                            prototype = true
                            continue
                        }
                        index != null && index < value.size -> value[index]
                        else -> return if (last) arrayMethod else null
                    }
                }
                is OpenUIObject -> {
                    val found = value[name]
                    value = when {
                        found != null -> found
                        name == "__proto__" -> {
                            value = if (prototype) OpenUIValue.NULL else OpenUIObject.Empty
                            prototype = true
                            continue
                        }
                        else -> return if (last) objectMethod else null
                    }
                }
                else -> return null
            }
            prototype = false
        }
        return value
    }

    private companion object {
        val OBJECT_METHODS = setOf(
            "toString", "toLocaleString", "valueOf", "hasOwnProperty", "propertyIsEnumerable", "isPrototypeOf",
            "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
        )
        val ARRAY_METHODS = setOf(
            "at", "concat", "copyWithin", "entries", "every", "fill", "filter", "find", "findIndex", "findLast",
            "findLastIndex", "flat", "flatMap", "forEach", "includes", "indexOf", "join", "keys", "lastIndexOf",
            "map", "pop", "push", "reduce", "reduceRight", "reverse", "shift", "slice", "some", "sort", "splice",
            "toReversed", "toSorted", "toSpliced", "unshift", "values", "with",
        )

        /** The text of an inherited method, as `String(fn)` writes it in Bun. */
        fun methodText(name: String, array: Boolean): OpenUIValue? = when {
            name == "constructor" -> OpenUIValue.of("function ${if (array) "Array" else "Object"}() { [native code] }")
            name in OBJECT_METHODS || (array && name in ARRAY_METHODS) -> OpenUIValue.of("function $name() {\n    [native code]\n}")
            else -> null
        }
    }
}

/** `same(read(item, field), value)`, with the path and the value's key built once. */
internal fun matchField(field: String, value: OpenUIValue): (OpenUIValue) -> Boolean {
    val target = sameKey(value)
    val reader = FieldReader(field)
    return { item -> reader.read(item)?.let { sameKey(it) == target } ?: false }
}

// ---- Intl (en-US) ----

/** A finite number as `toLocaleString("en-US", {maximumFractionDigits: 2})` writes it. */
internal fun localeNumber(value: Double): String = FormatAmount(value, places = 2, padded = false, compact = false).let { it.sign + it.text }

/**
 * A number as Intl's en-US formatter writes it, without a currency: [sign] and [text] (digits,
 * grouping, compact suffix). ICU rounds the shortest decimal representation of the double, a tie
 * away from zero (ECMA-402's default `halfExpand`); scaling or rounding the binary value first would
 * lose decimal ties. [places] fraction digits at most ([padded]: exactly); [compact]: K, M, B, T.
 */
internal class FormatAmount(value: Double, places: Int, padded: Boolean, compact: Boolean) {
    val sign: String = if (value.isSignMinus()) "-" else ""
    val text: String
    private val abbreviated: Boolean

    init {
        // The shortest decimal: its digits, and where the point falls among them.
        val shortest = BigDecimal(jsText(abs(value)))
        val mantissa = shortest.unscaledValue().toString()
        val point = mantissa.length - shortest.scale()
        var scale = if (compact) ((point - 1) / 3).coerceIn(0, 4) else 0
        val digits = roundedDigits(mantissa, point - 3 * scale, places)
        var integer = digits.subList(0, digits.size - places)
        var fraction = digits.subList(digits.size - places, digits.size)
        if (compact && scale < 4 && integer.size > 3) {
            // Rounding carried 999… into the next magnitude.
            scale += 1
            integer = listOf(1)
            fraction = emptyList()
        }
        if (!padded) fraction = fraction.dropLastWhile { it == 0 }
        val group = integer.size >= if (compact) 5 else 4
        val out = StringBuilder()
        integer.forEachIndexed { offset, digit ->
            if (group && offset > 0 && (integer.size - offset) % 3 == 0) out.append(',')
            out.append(digit)
        }
        if (fraction.isNotEmpty()) out.append('.').append(fraction.joinToString(""))
        abbreviated = scale > 0
        text = out.append(listOf("", "K", "M", "B", "T")[scale]).toString()
    }

    /** text.ts `currencyCode` and the symbol Bun's en-US data writes before the amount. */
    fun currencyPrefix(currency: String): String {
        // Upper-casing can expand one character (ß is SS), so check the length after it.
        if (currency.codePointCount(0, currency.length) > 3) return "$"
        val code = currency.uppercase()
        if (code.length != 3 || !code.all { it in 'A'..'Z' }) return "$"
        if (code == "SAR") return if (abbreviated) "⃁" else "‎⃁ "
        return CURRENCY_SYMBOLS[code] ?: (code + " ")
    }

    private companion object {
        // Keeps exactly `places` digits after the point, rounding a tie away from zero.
        fun roundedDigits(mantissa: String, point: Int, places: Int): List<Int> {
            val digits = List(maxOf(0, 1 - point)) { 0 } + mantissa.map { it - '0' }
            val keep = maxOf(1, point) + places
            val result = ArrayList(digits.take(keep))
            while (result.size < keep) result.add(0)
            if ((digits.getOrNull(keep) ?: 0) >= 5) {
                var i = result.size - 1
                while (i >= 0 && result[i] == 9) result[i--] = 0
                if (i >= 0) result[i] += 1 else result.add(0, 1)
            }
            return result
        }

        // The non-code prefixes in Bun's en-US ICU data. Other codes (unknown three-letter codes
        // too) print the code and a nonbreaking space.
        val CURRENCY_SYMBOLS = mapOf(
            "AUD" to "A$", "BRL" to "R$", "CAD" to "CA$", "CNY" to "CN¥", "EUR" to "€", "GBP" to "£",
            "HKD" to "HK$", "ILS" to "₪", "INR" to "₹", "JPY" to "¥", "KRW" to "₩", "MXN" to "MX$",
            "NZD" to "NZ$", "PHP" to "₱", "TWD" to "NT$", "USD" to "$", "VND" to "₫", "XCD" to "EC$",
            "XAF" to "FCFA ", "XCG" to "Cg. ", "XOF" to "F CFA ",
            "XPF" to "CFPF ", "XXX" to "¤",
        )
    }
}
