package com.openui.lang

import java.math.BigDecimal
import java.math.BigInteger
import java.math.MathContext
import java.math.RoundingMode

/**
 * JavaScript number formatting and coercion (native; JS gives these for free): `Number::toString`,
 * `Number(s)`, `parseFloat`, ToBoolean, `==`, `Object.is`, `String(x)` and `Math.round`, over
 * internal values ([Lowered]: a static [OpenUIValue], an expression, or a dynamic container).
 */
internal object JsCoercion {
    // ─── Whitespace ───

    /** JavaScript WhiteSpace and LineTerminator (`String.prototype.trim`, `\s`). */
    fun isJsWs(c: Char): Boolean {
        val x = c.code
        if (x <= 0x20) return x == 0x20 || (x in 0x09..0x0D)
        if (x < 0xA0) return false
        return x == 0xA0 || x == 0x1680 || (x in 0x2000..0x200A) || x == 0x2028 || x == 0x2029 ||
            x == 0x202F || x == 0x205F || x == 0x3000 || x == 0xFEFF
    }

    fun trim(s: CharSequence): String {
        var a = 0
        var b = s.length
        while (a < b && isJsWs(s[a])) a++
        while (b > a && isJsWs(s[b - 1])) b--
        return s.subSequence(a, b).toString()
    }

    fun trimEnd(s: CharSequence): String {
        var b = s.length
        while (b > 0 && isJsWs(s[b - 1])) b--
        return s.subSequence(0, b).toString()
    }

    fun isAsciiWord(c: Char): Boolean = (c in 'a'..'z') || (c in 'A'..'Z') || (c in '0'..'9') || c == '_'

    // ─── Numbers ───

    /** ECMA-262 Number::toString(10). */
    fun numToStr(d: Double): String {
        if (d.isNaN()) return "NaN"
        if (d == 0.0) return "0"
        if (d.isInfinite()) return if (d > 0) "Infinity" else "-Infinity"
        if (d < 0) return "-" + numToStr(-d)
        if (d < 9.007199254740992E15 && d == Math.floor(d)) return d.toLong().toString()
        val exact = BigDecimal(d)
        var chosen: BigDecimal? = null
        for (p in 1..17) {
            val r = exact.round(MathContext(p, RoundingMode.HALF_EVEN))
            if (r.toDouble() == d) { chosen = r; break }
        }
        val r = (chosen ?: exact.round(MathContext(17, RoundingMode.HALF_EVEN))).stripTrailingZeros()
        val digits = r.unscaledValue().toString()
        val k = digits.length
        val n = k - r.scale()
        val sb = StringBuilder()
        if (n in k..21) {
            sb.append(digits)
            for (i in 0 until n - k) sb.append('0')
        } else if (n in 1..21) {
            sb.append(digits, 0, n).append('.').append(digits, n, k)
        } else if (n > -6 && n <= 0) {
            sb.append("0.")
            for (i in 0 until -n) sb.append('0')
            sb.append(digits)
        } else {
            val e = n - 1
            sb.append(digits[0])
            if (k > 1) sb.append('.').append(digits, 1, k)
            sb.append('e').append(if (e >= 0) '+' else '-').append(Math.abs(e))
        }
        return sb.toString()
    }

    private fun asciiDigit(c: Char, radix: Int): Boolean = when (radix) {
        2 -> c == '0' || c == '1'
        8 -> c in '0'..'7'
        16 -> (c in '0'..'9') || (c in 'a'..'f') || (c in 'A'..'F')
        else -> c in '0'..'9'
    }

    private fun isDecimalLiteral(s: String): Boolean {
        var i = 0
        val n = s.length
        if (i < n && (s[i] == '+' || s[i] == '-')) i++
        var digits = 0
        while (i < n && s[i] in '0'..'9') { i++; digits++ }
        if (i < n && s[i] == '.') {
            i++
            while (i < n && s[i] in '0'..'9') { i++; digits++ }
        }
        if (digits == 0) return false
        if (i < n && (s[i] == 'e' || s[i] == 'E')) {
            i++
            if (i < n && (s[i] == '+' || s[i] == '-')) i++
            val start = i
            while (i < n && s[i] in '0'..'9') i++
            if (i == start) return false
        }
        return i == n
    }

    /** ECMA-262 StringToNumber (`Number(s)`). */
    fun stringToNumber(s0: String): Double {
        val s = trim(s0)
        if (s.isEmpty()) return 0.0
        if (s.length > 2 && s[0] == '0') {
            val radix = when (s[1]) {
                'x', 'X' -> 16
                'o', 'O' -> 8
                'b', 'B' -> 2
                else -> 0
            }
            if (radix != 0) {
                for (i in 2 until s.length) if (!asciiDigit(s[i], radix)) return Double.NaN
                return BigInteger(s.substring(2), radix).toDouble()
            }
        }
        when (s) {
            "Infinity", "+Infinity" -> return Double.POSITIVE_INFINITY
            "-Infinity" -> return Double.NEGATIVE_INFINITY
        }
        if (!isDecimalLiteral(s)) return Double.NaN
        return try { java.lang.Double.parseDouble(s) } catch (e: NumberFormatException) { Double.NaN }
    }

    /** Global `parseFloat`. */
    fun parseFloat(s0: String): Double {
        var a = 0
        while (a < s0.length && isJsWs(s0[a])) a++
        val s = s0.substring(a)
        var j = 0
        if (j < s.length && (s[j] == '+' || s[j] == '-')) j++
        if (s.startsWith("Infinity", j)) return if (s.startsWith("-")) Double.NEGATIVE_INFINITY else Double.POSITIVE_INFINITY
        var digits = 0
        while (j < s.length && s[j] in '0'..'9') { j++; digits++ }
        if (j < s.length && s[j] == '.') {
            j++
            while (j < s.length && s[j] in '0'..'9') { j++; digits++ }
        }
        if (digits == 0) return Double.NaN
        var end = j
        if (j < s.length && (s[j] == 'e' || s[j] == 'E')) {
            var k = j + 1
            if (k < s.length && (s[k] == '+' || s[k] == '-')) k++
            val ds = k
            while (k < s.length && s[k] in '0'..'9') k++
            if (k > ds) end = k
        }
        return try { java.lang.Double.parseDouble(s.substring(0, end)) } catch (e: NumberFormatException) { Double.NaN }
    }

    /** JS `Math.round` in doubles: `floor(x)`, plus one when `x - floor(x) >= 0.5`; keeps `-0`. */
    fun jsRound(x: Double): Double {
        if (x.isNaN() || x.isInfinite()) return x
        if (x == Math.floor(x)) return x
        var r = Math.floor(x)
        if (x - r >= 0.5) r += 1.0
        if (r == 0.0 && x < 0) return -0.0
        return r
    }

    // ─── Coercions ───

    /** lang-core builtins.ts toNumber: numbers, numeric strings (NaN as 0), booleans; anything else 0. */
    fun toNumber(v: OpenUIValue): Double = when (v) {
        is OpenUIValue.Num -> v.value
        is OpenUIValue.Str -> { val n = stringToNumber(v.value); if (n.isNaN()) 0.0 else n }
        is OpenUIValue.Bool -> if (v.value) 1.0 else 0.0
        is OpenUIValue.Null, is OpenUIArray, is OpenUIObject, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> 0.0
    }

    fun toNumber(v: Lowered): Double = when (v) {
        is Lowered.Value -> toNumber(v.pv)
        is Lowered.Expr, is LArr, is LObj, is LElement -> 0.0
    }

    /** ToBoolean. */
    fun truthy(v: OpenUIValue): Boolean = when (v) {
        is OpenUIValue.Null -> false
        is OpenUIValue.Bool -> v.value
        is OpenUIValue.Num -> !(v.value == 0.0 || v.value.isNaN())
        is OpenUIValue.Str -> v.value.isNotEmpty()
        is OpenUIArray, is OpenUIObject, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> true
    }

    fun truthy(v: Lowered): Boolean = when (v) {
        is Lowered.Value -> truthy(v.pv)
        is Lowered.Expr, is LArr, is LObj, is LElement -> true
    }

    fun isNullish(v: Lowered): Boolean = v is Lowered.Value && v.pv is OpenUIValue.Null

    /** `typeof` for values (`object` for null and containers). */
    fun typeOf(v: OpenUIValue): String = when (v) {
        is OpenUIValue.Null -> if (v.isAbsent) "undefined" else "object"
        is OpenUIValue.Bool -> "boolean"
        is OpenUIValue.Num -> "number"
        is OpenUIValue.Str -> "string"
        is OpenUIArray, is OpenUIObject, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> "object"
    }

    fun typeOf(v: Lowered): String = when (v) {
        is Lowered.Value -> typeOf(v.pv)
        is Lowered.Expr, is LArr, is LObj, is LElement -> "object"
    }

    fun isArray(v: OpenUIValue): Boolean = v is OpenUIArray
    fun isArray(v: Lowered): Boolean = v is LArr || (v is Lowered.Value && v.pv is OpenUIArray)

    /** `Array.isArray(v) ? "array" : typeof v`. */
    fun jsType(v: Lowered): String = if (isArray(v)) "array" else typeOf(v)
    fun jsType(v: OpenUIValue): String = if (isArray(v)) "array" else typeOf(v)

    private fun isPrimitive(v: OpenUIValue): Boolean = v is OpenUIValue.Null || v is OpenUIValue.Bool || v is OpenUIValue.Num || v is OpenUIValue.Str

    /** Strict equality: primitives by value (NaN unequal), containers by identity. */
    fun strictEquals(a: OpenUIValue, b: OpenUIValue): Boolean = when {
        a is OpenUIValue.Num && b is OpenUIValue.Num -> a.value == b.value
        a is OpenUIValue.Str && b is OpenUIValue.Str -> a.value == b.value
        a is OpenUIValue.Bool && b is OpenUIValue.Bool -> a.value == b.value
        a is OpenUIValue.Null && b is OpenUIValue.Null -> a.isAbsent == b.isAbsent
        else -> a === b
    }

    /** Strict equality of lowered values: a dynamic container equals only itself. */
    fun strictEquals(a: Lowered, b: Lowered): Boolean =
        if (a is Lowered.Value && b is Lowered.Value) strictEquals(a.pv, b.pv) else a === b

    /** `Object.is`. */
    fun sameValue(a: OpenUIValue, b: OpenUIValue): Boolean {
        if (a is OpenUIValue.Num && b is OpenUIValue.Num) return java.lang.Double.doubleToLongBits(a.value) == java.lang.Double.doubleToLongBits(b.value)
        return strictEquals(a, b)
    }

    /** SameValueZero (`Array.prototype.includes`). */
    fun sameValueZero(a: OpenUIValue, b: OpenUIValue): Boolean {
        if (a is OpenUIValue.Num && b is OpenUIValue.Num) return a.value == b.value || (a.value.isNaN() && b.value.isNaN())
        return strictEquals(a, b)
    }

    /** IsLooselyEqual (`==`) of lowered values: a dynamic container is an object compared by identity. */
    fun looseEquals(a: Lowered, b: Lowered): Boolean {
        if (a is Lowered.Value && b is Lowered.Value) return looseEquals(a.pv, b.pv)
        if (a === b) return true
        // One dynamic container (an object): equal to nothing else but itself, unless the other side
        // is a primitive, which compares with its ToPrimitive form.
        val other = if (a is Lowered.Value) a.pv else if (b is Lowered.Value) b.pv else return false
        val container = if (a is Lowered.Value) b else a
        if (!isPrimitive(other) || other is OpenUIValue.Null) return false
        val prim = OpenUIValue.Str(if (isArray(container)) toJsString(container) else "[object Object]")
        return looseEquals(other, prim)
    }

    /** IsLooselyEqual (`==`). */
    fun looseEquals(a: OpenUIValue, b: OpenUIValue): Boolean {
        val ap = isPrimitive(a)
        val bp = isPrimitive(b)
        if (!ap && !bp) return a === b
        if (a is OpenUIValue.Null || b is OpenUIValue.Null) return a is OpenUIValue.Null && b is OpenUIValue.Null
        if (ap && bp) {
            if (a.javaClass == b.javaClass) return strictEquals(a, b)
            if (a is OpenUIValue.Num && b is OpenUIValue.Str) return a.value == stringToNumber(b.value)
            if (a is OpenUIValue.Str && b is OpenUIValue.Num) return stringToNumber(a.value) == b.value
            if (a is OpenUIValue.Bool) return looseEquals(OpenUIValue.Num(if (a.value) 1.0 else 0.0), b)
            if (b is OpenUIValue.Bool) return looseEquals(a, OpenUIValue.Num(if (b.value) 1.0 else 0.0))
            return false
        }
        // One container, one primitive (not null).
        if (a is OpenUIValue.Bool) return looseEquals(OpenUIValue.Num(if (a.value) 1.0 else 0.0), b)
        if (b is OpenUIValue.Bool) return looseEquals(a, OpenUIValue.Num(if (b.value) 1.0 else 0.0))
        return if (ap) looseEquals(a, toPrimitive(b)) else looseEquals(toPrimitive(a), b)
    }

    /** ToPrimitive of a container: an array joins, anything else is "[object Object]". */
    private fun toPrimitive(v: OpenUIValue): OpenUIValue = OpenUIValue.Str(if (v is OpenUIArray) toJsString(v) else "[object Object]")

    /** `String(v)` for a primitive. */
    private fun primitiveString(v: OpenUIValue): String? = when (v) {
        is OpenUIValue.Null -> if (v.isAbsent) "undefined" else "null"
        is OpenUIValue.Bool -> if (v.value) "true" else "false"
        is OpenUIValue.Num -> numToStr(v.value)
        is OpenUIValue.Str -> v.value
        is OpenUIArray, is OpenUIObject, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> null
    }

    private fun primitiveString(v: Lowered): String? = if (v is Lowered.Value) primitiveString(v.pv) else null

    fun toJsString(v: OpenUIValue): String = toJsString(v.lw())

    /**
     * `String(v)`, iterative: arrays join their items with "," (null and undefined items as ""),
     * every other container is "[object Object]". Throws [SizeLimitExceeded] past [MAX_STRING_LENGTH].
     */
    fun toJsString(v: Lowered): String = jsString(v, -1)

    /**
     * [toJsString] for display: at most [max] characters, cut on a code point. Arrays are walked only as
     * far as the text reaches, so a shared-array DAG costs at most [max] steps. It never throws.
     */
    fun toJsString(v: OpenUIValue, max: Int): String {
        val bound = max.coerceAtLeast(0)
        val s = jsString(v.lw(), bound)
        if (s.length <= bound) return s
        var end = bound
        if (end > 0 && Character.isHighSurrogate(s[end - 1])) end--
        return s.substring(0, end)
    }

    /** `String(v)`; with [max] >= 0 it stops once the text passes [max] characters (and never throws). */
    private fun jsString(v: Lowered, max: Int): String {
        primitiveString(v)?.let { return it }
        if (!isArray(v)) return "[object Object]"
        val sb = StringBuilder()
        fun put(s: CharSequence) {
            if (max < 0) appendBounded(sb, s) else sb.append(s, 0, minOf(s.length, max + 1 - sb.length))
        }
        var steps = 0
        // Explicit stack of (array, next index).
        val arrays = ArrayList<Lowered>()
        val positions = IntArrayList()
        arrays.add(v)
        positions.add(0)
        while (arrays.isNotEmpty()) {
            if (max >= 0 && (sb.length > max || steps++ > max)) break
            val top = arrays.size - 1
            val arr = arrays[top]
            val i = positions[top]
            val n = arrayLength(arr)
            if (i >= n) {
                arrays.removeAt(top)
                positions.removeLast()
                continue
            }
            positions[top] = i + 1
            if (i > 0) put(",")
            val item = arrayItem(arr, i)
            if (isNullish(item)) continue
            val s = primitiveString(item)
            if (s != null) { put(s); continue }
            if (isArray(item)) { arrays.add(item); positions.add(0) } else put("[object Object]")
        }
        return sb.toString()
    }

    fun arrayLength(v: Lowered): Int = when (v) {
        is LArr -> v.items.size
        is Lowered.Value -> (v.pv as? OpenUIArray)?.array?.size ?: 0
        is Lowered.Expr, is LObj, is LElement -> 0
    }

    fun arrayItem(v: Lowered, i: Int): Lowered = when (v) {
        is LArr -> v.items[i]
        is Lowered.Value -> (v.pv as? OpenUIArray)?.array?.get(i)?.lw() ?: Lowered.UNDEFINED
        is Lowered.Expr, is LObj, is LElement -> Lowered.UNDEFINED
    }

    /** `String(v)` for diagnostics: never throws; past the size limit it is a placeholder. */
    fun toJsStringLenient(v: Lowered): String = try { toJsString(v) } catch (e: SizeLimitExceeded) { "<value too large>" }
    fun toJsStringLenient(v: OpenUIValue): String = toJsStringLenient(v.lw())

    /** Public `toJsString`: a size-limit becomes [OpenUIException]. */
    fun toJsStringPublic(v: OpenUIValue): String = try {
        toJsString(v)
    } catch (e: SizeLimitExceeded) {
        throw OpenUIException(OpenUIError.sizeLimit(null))
    }

    /**
     * One JSON string escape (JSON.parse): [at] is the character after the backslash, [end] where the
     * string's content ends. Appends the escaped character to [sb] and returns the index after the
     * escape, or -1 for a bad escape.
     */
    fun jsonEscape(s: CharSequence, at: Int, end: Int, sb: StringBuilder): Int {
        if (at >= end) return -1
        when (s[at]) {
            '"' -> sb.append('"')
            '\\' -> sb.append('\\')
            '/' -> sb.append('/')
            'b' -> sb.append('\b')
            'f' -> sb.append('\u000C')
            'n' -> sb.append('\n')
            'r' -> sb.append('\r')
            't' -> sb.append('\t')
            'u' -> {
                if (at + 4 >= end) return -1
                var code = 0
                for (k in 1..4) {
                    val d = hexDigit(s[at + k])
                    if (d < 0) return -1
                    code = code * 16 + d
                }
                sb.append(code.toChar())
                return at + 5
            }
            else -> return -1
        }
        return at + 1
    }

    /** An ASCII hex digit's value, or -1 (JS escapes and URLs accept ASCII hex only). */
    fun hexDigit(c: Char): Int = when (c) {
        in '0'..'9' -> c - '0'
        in 'a'..'f' -> c - 'a' + 10
        in 'A'..'F' -> c - 'A' + 10
        else -> -1
    }

    /** `String(x ?? "")`. */
    fun stringOrEmpty(v: Lowered): String = if (isNullish(v)) "" else toJsString(v)
}

/** A growable int list (no boxing) for explicit stacks. */
internal class IntArrayList(capacity: Int = 16) {
    private var data = IntArray(capacity)
    var size = 0
        private set

    fun add(v: Int) {
        if (size == data.size) data = data.copyOf(size * 2)
        data[size++] = v
    }

    operator fun get(i: Int): Int = data[i]
    operator fun set(i: Int, v: Int) { data[i] = v }
    fun removeLast(): Int = data[--size]
    fun isEmpty(): Boolean = size == 0
    fun isNotEmpty(): Boolean = size != 0
    fun clear() { size = 0 }
    fun toArray(): IntArray = data.copyOf(size)
}
