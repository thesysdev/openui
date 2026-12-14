package com.openui.intelligentui.drawing.model

import java.util.Collections
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.tan

/** Input limits in UTF-16 code units and scene limits in drawable nodes. */
internal object SvgLimits {
    const val MAX_PATH_LENGTH = 19_999
    const val MAX_POINTS_LENGTH = 19_999
    const val MAX_VIEW_BOX_LENGTH = 19_999
    const val MAX_TRANSFORM_LENGTH = 500

    // The shortest list starts with "0 0" and adds four characters for each pair.
    const val MAX_POINTS = (MAX_POINTS_LENGTH + 1) / 4

    // Swift's typed G only accepts leaf shapes. The total scene budget is local to this port.
    const val MAX_GROUP_DEPTH = 1
    const val MAX_SHAPES = 1_000
    const val MAX_FONT_SIZE = 4_096.0
}

internal data class SvgPoint(val x: Double, val y: Double)

/** SVG matrix(a b c d e f), where x' = ax + cy + e and y' = bx + dy + f. */
internal data class SvgAffine(
    val a: Double = 1.0,
    val b: Double = 0.0,
    val c: Double = 0.0,
    val d: Double = 1.0,
    val e: Double = 0.0,
    val f: Double = 0.0,
) {
    /** Exports the six coefficients in SVG argument order. */
    fun toSvgValues(): DoubleArray = doubleArrayOf(a, b, c, d, e, f)

    fun map(point: SvgPoint): SvgPoint = SvgPoint(
        a * point.x + c * point.y + e,
        b * point.x + d * point.y + f,
    )

    /** Multiplies these matrices. The right operand acts on the point first. */
    operator fun times(right: SvgAffine): SvgAffine = SvgAffine(
        a * right.a + c * right.b,
        b * right.a + d * right.b,
        a * right.c + c * right.d,
        b * right.c + d * right.d,
        a * right.e + c * right.f + e,
        b * right.e + d * right.f + f,
    )
}

internal fun <T> svgSnapshot(values: Collection<T>): List<T> =
    Collections.unmodifiableList(ArrayList(values))

internal fun svgFinite(value: Double?): Double? = value?.takeIf { it.isFinite() }

/** Clamps a finite opacity; an omitted or nonfinite value is left unspecified. */
internal fun parseSvgOpacity(value: Double?): Double? = svgFinite(value)?.coerceIn(0.0, 1.0)

private const val SVG_SPACE = " \t\r\n\u000c"
private const val JS_SPACE = SVG_SPACE + "\u000b\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005" +
    "\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"

internal fun String.trimSvgAttribute(): String = trim { it in JS_SPACE }

private class SvgInput(private val text: String) {
    var index: Int = 0
        private set
    val next: Char? get() = text.getOrNull(index)

    fun take(): Char? = next?.also { index++ }

    fun skipSpaces(spaces: String = SVG_SPACE) {
        while (next?.let { it in spaces } == true) index++
    }

    fun separator(spaces: String = SVG_SPACE): Boolean {
        val start = index
        skipSpaces(spaces)
        if (next == ',') take()
        skipSpaces(spaces)
        return index > start
    }

    fun readWhile(accept: (Char) -> Boolean): String {
        val start = index
        while (next?.let(accept) == true) index++
        return text.substring(start, index)
    }

    fun number(): String? {
        val start = index
        if (next == '+' || next == '-') take()
        val integer = digits()
        if (next == '.') {
            take()
            if (!digits()) return null
        } else if (!integer) {
            return null
        }
        if ((next == 'e' || next == 'E') && text.getOrNull(index + 1)?.let { it !in "xm" } == true) {
            take()
            if (next == '+' || next == '-') take()
            if (!digits()) return null
        }
        val token = text.substring(start, index)
        return token.takeIf { it.toDoubleOrNull()?.isFinite() == true }
    }

    private fun digits(): Boolean {
        val start = index
        while (next in '0'..'9') index++
        return index > start
    }
}

internal data class SvgBox(val minX: Double, val minY: Double, val width: Double, val height: Double)

internal data class SvgFit(val scale: Double, val offsetX: Double, val offsetY: Double)

/** Parsed viewBox and the width field used by upstream's default layout cap. */
internal data class SvgViewBox(val box: SvgBox?, val naturalWidth: Double?) {
    /** Width ceiling when the width prop is absent. */
    val defaultMaxWidth: Double?
        get() = naturalWidth?.takeIf { it > 0 }?.let { maxOf(280.0, it * 1.5) }

    /** Height divided by width for automatic sizing. Use 150 when no ratio is available. */
    val heightRatio: Double?
        get() = box?.takeIf { it.width > 0 && it.height > 0 }?.let { svgFinite(it.height / it.width) }

    /**
     * Fits into the measured viewport with xMidYMid meet. Apply scale first, then offset.
     * A null result suppresses drawing. An ignored viewBox uses the viewport's own coordinates.
     */
    fun fit(width: Double, height: Double): SvgFit? {
        if (!width.isFinite() || !height.isFinite() || width <= 0 || height <= 0) return null
        val bounds = box ?: return SvgFit(1.0, 0.0, 0.0)
        if (bounds.width == 0.0 || bounds.height == 0.0) return null
        val scale = minOf(width / bounds.width, height / bounds.height)
        val x = (width - bounds.width * scale) / 2 - bounds.minX * scale
        val y = (height - bounds.height * scale) / 2 - bounds.minY * scale
        return if (scale > 0 && scale.isFinite() && x.isFinite() && y.isFinite()) SvgFit(scale, x, y) else null
    }

    companion object {
        /** The upstream fallback and the 160-unit-wide standalone drawing's grid. */
        val Hundred = SvgViewBox(SvgBox(0.0, 0.0, 100.0, 100.0), 100.0)
    }
}

/** Applies the upstream viewBox filter, then reads the SVG viewport the browser would use. */
internal fun parseSvgViewBox(value: String?): SvgViewBox {
    if (value == null || value.length > SvgLimits.MAX_VIEW_BOX_LENGTH) return SvgViewBox.Hundred
    val fields = SvgInput(value)
    fields.skipSpaces(JS_SPACE)
    val tokens = List(4) { index ->
        if (index > 0 && !fields.separator(JS_SPACE)) return SvgViewBox.Hundred
        fields.readWhile { it in '0'..'9' || it == '-' || it == '.' }
            .ifEmpty { return SvgViewBox.Hundred }
    }
    fields.skipSpaces(JS_SPACE)
    if (fields.next != null) return SvgViewBox.Hundred

    val natural = svgFinite(tokens[2].toDoubleOrNull())
    val input = SvgInput(value)
    input.skipSpaces()
    val numbers = List(4) { index ->
        if (index > 0) input.separator()
        input.number()?.toDouble() ?: return SvgViewBox(null, natural)
    }
    input.skipSpaces()
    if (input.next != null || numbers[2] < 0 || numbers[3] < 0) return SvgViewBox(null, natural)
    return SvgViewBox(SvgBox(numbers[0], numbers[1], numbers[2], numbers[3]), natural)
}

private fun Char.isPointCharacter(): Boolean = this in '0'..'9' || this in ",.eE+-" || this in JS_SPACE

/** Reads complete pairs up to the first SVG number error; a refused attribute returns an empty list. */
internal fun parseSvgPoints(value: String?): List<SvgPoint> {
    if (value == null || value.length > SvgLimits.MAX_POINTS_LENGTH || !value.all { it.isPointCharacter() }) {
        return emptyList()
    }
    val input = SvgInput(value)
    input.skipSpaces()
    val points = mutableListOf<SvgPoint>()
    while (input.next != null && points.size < SvgLimits.MAX_POINTS) {
        val x = input.number()?.toDouble() ?: break
        input.separator()
        val y = input.number()?.toDouble() ?: break
        input.separator()
        points.add(SvgPoint(x, y))
    }
    return svgSnapshot(points)
}

private val transformArities = mapOf(
    "translate" to setOf(1, 2), "scale" to setOf(1, 2), "rotate" to setOf(1, 3),
    "skewX" to setOf(1), "skewY" to setOf(1), "matrix" to setOf(6),
)

/** Parses a whole SVG transform list. Invalid, empty or nonfinite transforms are omitted. */
internal fun parseSvgTransform(value: String?): SvgAffine? {
    if (value == null || value.length > SvgLimits.MAX_TRANSFORM_LENGTH) return null
    val input = SvgInput(value.trimSvgAttribute())
    if (input.next == null) return null
    var transform = SvgAffine()
    while (input.next != null) {
        val name = input.readWhile { it in 'a'..'z' || it in 'A'..'Z' }
        val arities = transformArities[name] ?: return null
        if (input.take() != '(') return null
        input.skipSpaces()
        val args = mutableListOf<Double>()
        while (true) {
            args.add(input.number()?.toDouble() ?: return null)
            val previousEnd = input.index
            input.skipSpaces()
            if (input.next == ')') break
            // Upstream requires spaces or a comma between arguments.
            if (input.next == ',') {
                input.take()
                input.skipSpaces()
            } else if (input.index == previousEnd) {
                return null
            }
        }
        input.take()
        if (args.size !in arities) return null
        transform *= transformMatrix(name, args)
        input.skipSpaces()
    }
    return transform.takeIf { it.toSvgValues().all(Double::isFinite) }
}

private fun transformMatrix(name: String, args: List<Double>): SvgAffine {
    val first = args[0]
    return when (name) {
        "translate" -> SvgAffine(e = first, f = args.getOrElse(1) { 0.0 })
        "scale" -> SvgAffine(a = first, d = args.getOrElse(1) { first })
        "rotate" -> {
            val angle = Math.toRadians(first)
            val matrix = SvgAffine(a = cos(angle), b = sin(angle), c = -sin(angle), d = cos(angle))
            if (args.size == 1) matrix else {
                val x = args[1]
                val y = args[2]
                SvgAffine(e = x, f = y) * matrix * SvgAffine(e = -x, f = -y)
            }
        }
        "skewX" -> SvgAffine(c = tan(Math.toRadians(first)))
        "skewY" -> SvgAffine(b = tan(Math.toRadians(first)))
        else -> SvgAffine(first, args[1], args[2], args[3], args[4], args[5])
    }
}

private val pathArities = mapOf(
    'm' to 2, 'l' to 2, 'h' to 1, 'v' to 1, 'c' to 6, 's' to 4, 'q' to 4, 't' to 2, 'a' to 7, 'z' to 0,
)

/**
 * Validates every command and returns path data ready for Compose's PathParser.
 * Explicit spaces preserve compact SVG numbers and arc flags. Empty or malformed data returns null.
 */
internal fun parseSvgPathData(value: String?): String? {
    if (value == null || value.length > SvgLimits.MAX_PATH_LENGTH) return null
    val input = SvgInput(value)
    input.skipSpaces()
    if (input.next != 'M' && input.next != 'm') return null
    val result = StringBuilder(value.length)
    while (input.next != null) {
        val command = input.take() ?: return null
        val arity = pathArities[command.lowercaseChar()] ?: return null
        if (result.isNotEmpty()) result.append(' ')
        input.skipSpaces()
        if (arity == 0) {
            result.append(command)
            continue
        }

        var segment = command
        val arc = command == 'A' || command == 'a'
        do {
            val arguments = List(arity) { slot ->
                val token = if (arc && (slot == 3 || slot == 4)) {
                    input.take()?.takeIf { it == '0' || it == '1' }?.toString()
                } else {
                    input.number()?.takeIf { it.toFloatOrNull()?.isFinite() == true }
                } ?: return null
                input.separator()
                // Compose's numeric scanner can drop arguments with an explicit leading plus.
                token.replace("+", "")
            }
            if (arc) {
                result.appendArc(segment, arguments)
            } else {
                result.append(segment)
                arguments.forEach { result.append(' ').append(it) }
            }
            if (input.next == null || input.next?.lowercaseChar() in pathArities) break
            result.append(' ')
            segment = when (segment) {
                'M' -> 'L'
                'm' -> 'l'
                else -> segment
            }
        } while (true)
    }
    return result.toString()
}

private fun StringBuilder.appendArc(command: Char, arguments: List<String>) {
    // SVG treats a zero radius as a line and uses absolute values for negative radii.
    if (arguments[0].toFloat() == 0f || arguments[1].toFloat() == 0f) {
        append(if (command == 'A') 'L' else 'l')
        append(' ').append(arguments[5]).append(' ').append(arguments[6])
    } else {
        append(command)
        append(' ').append(arguments[0].removePrefix("-"))
        append(' ').append(arguments[1].removePrefix("-"))
        for (slot in 2..6) append(' ').append(arguments[slot])
    }
}
