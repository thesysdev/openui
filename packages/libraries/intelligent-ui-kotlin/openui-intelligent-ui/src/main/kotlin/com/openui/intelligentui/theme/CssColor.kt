// A CSS colour, as a browser would paint it. Upstream passes a model's raw colour string to the page's
// CSS (shared/props.ts), and its theme writes colours as CSS (oklch(), hex, color-mix()), so this reads
// the same text: named colours, transparent and currentColor, hex, rgb(), hsl(), hwb(), lab(), lch(),
// oklab(), oklch() and color-mix() in srgb, srgb-linear, oklab or oklch. Anything else a browser knows
// (color(), relative colours, system colours, light-dark(), calc(), other mixing spaces) is no colour,
// as an invalid value is in a browser. A port of the Swift port's ThemeColor.swift.
//
// Conversions follow CSS Color 4: Björn Ottosson's OKLab matrices (the ones upstream's
// react-components uses), and CIE Lab and LCH in D50 adapted to D65 with Bradford. The maths keeps the
// extended range in doubles; only the final Compose Color is clamped to sRGB.
package com.openui.intelligentui

import androidx.compose.ui.graphics.Color
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** A colour as extended-range, gamma-encoded sRGB with its alpha (0 transparent to 1), in doubles. */
internal data class Rgba(val r: Double, val g: Double, val b: Double, val a: Double = 1.0) {
    val isFinite: Boolean get() = r.isFinite() && g.isFinite() && b.isFinite() && a.isFinite()

    /** The Compose colour, clamped to sRGB (Compose's default space cannot hold the extended range). */
    fun toColor(): Color = Color(
        r.coerceIn(0.0, 1.0).toFloat(), g.coerceIn(0.0, 1.0).toFloat(),
        b.coerceIn(0.0, 1.0).toFloat(), a.coerceIn(0.0, 1.0).toFloat(),
    )

    /** `color-mix(in srgb, this <fraction>, transparent)`: the same colour, its alpha scaled. */
    fun withAlphaScaled(fraction: Double): Rgba = copy(a = a * fraction)

    /** `color-mix(in oklch, this <fraction>, other)`. */
    fun mixedInOklch(fraction: Double, other: Rgba): Rgba =
        ColorMix.mix(ColorMix.Space.Oklch, ColorMix.Hue.Shorter, this, fraction, other, 1 - fraction)

    companion object {
        /** `oklch(l c h / alpha)`. */
        fun oklch(l: Double, c: Double, h: Double, alpha: Double = 1.0): Rgba {
            val radians = ColorSpaces.normalizedHue(h) * PI / 180
            return ColorSpaces.fromOklab(l, c * cos(radians), c * sin(radians), alpha)
        }

        /** `#rrggbb`. */
        fun hex(value: Int): Rgba = Rgba(((value shr 16) and 0xff) / 255.0, ((value shr 8) and 0xff) / 255.0, (value and 0xff) / 255.0)

        fun of(color: Color): Rgba = Rgba(color.red.toDouble(), color.green.toDouble(), color.blue.toDouble(), color.alpha.toDouble())
    }
}

/** What a CSS colour value paints: a colour, or the text colour where it is used. */
internal sealed interface CssPaint {
    data class Solid(val color: Rgba) : CssPaint

    /** `currentColor`: the text colour where it is used. */
    data object CurrentColor : CssPaint

    companion object {
        /** The paint [text] names, or null when it names none this reader knows. Never throws; nesting is bounded. */
        fun parse(text: String): CssPaint? = CssColorParser(text).parseWhole()
    }
}

internal object ColorSpaces {
    fun toLinear(c: Double): Double {
        val a = abs(c)
        val v = if (a <= 0.04045) a / 12.92 else ((a + 0.055) / 1.055).pow(2.4)
        return if (c < 0) -v else v
    }

    fun fromLinear(c: Double): Double {
        val a = abs(c)
        val v = if (a <= 0.0031308) a * 12.92 else 1.055 * a.pow(1 / 2.4) - 0.055
        return if (c < 0) -v else v
    }

    fun fromLinearSrgb(r: Double, g: Double, b: Double, alpha: Double): Rgba = Rgba(fromLinear(r), fromLinear(g), fromLinear(b), alpha)

    fun fromOklab(l: Double, a: Double, b: Double, alpha: Double): Rgba {
        val l1 = l + 0.3963377774 * a + 0.2158037573 * b
        val m1 = l - 0.1055613458 * a - 0.0638541728 * b
        val s1 = l - 0.0894841775 * a - 1.2914855480 * b
        val l3 = l1 * l1 * l1
        val m3 = m1 * m1 * m1
        val s3 = s1 * s1 * s1
        return fromLinearSrgb(
            4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
            -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
            -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3,
            alpha,
        )
    }

    /** OKLab of [c] as (l, a, b). */
    fun toOklab(c: Rgba): DoubleArray {
        val r = toLinear(c.r)
        val g = toLinear(c.g)
        val b = toLinear(c.b)
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return doubleArrayOf(
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
        )
    }

    /** CIE Lab (D50) to sRGB, through XYZ adapted to D65 with Bradford. */
    fun fromLab(lightness: Double, a: Double, b: Double, alpha: Double): Rgba {
        val kappa = 24389.0 / 27
        val epsilon = 216.0 / 24389
        val f1 = (lightness + 16) / 116
        val f0 = a / 500 + f1
        val f2 = f1 - b / 200
        val x = if (f0 * f0 * f0 > epsilon) f0 * f0 * f0 else (116 * f0 - 16) / kappa
        val y = if (lightness > kappa * epsilon) f1 * f1 * f1 else lightness / kappa
        val z = if (f2 * f2 * f2 > epsilon) f2 * f2 * f2 else (116 * f2 - 16) / kappa
        val xx = x * 0.3457 / 0.3585
        val zz = z * (1 - 0.3457 - 0.3585) / 0.3585
        val x65 = 0.955473421488075 * xx - 0.02309845494876471 * y + 0.06325924320057072 * zz
        val y65 = -0.0283697093338637 * xx + 1.0099953980813041 * y + 0.021041441191917323 * zz
        val z65 = 0.012314014864481998 * xx - 0.020507649298898964 * y + 1.330365926242124 * zz
        return fromLinearSrgb(
            3.2409699419045226 * x65 - 1.537383177570094 * y65 - 0.4986107602930034 * z65,
            -0.9692436362808796 * x65 + 1.8759675015077202 * y65 + 0.04155505740717559 * z65,
            0.05563007969699366 * x65 - 0.20397695888897652 * y65 + 1.0569715142428786 * z65,
            alpha,
        )
    }

    fun fromHsl(hue: Double, saturation: Double, lightness: Double, alpha: Double): Rgba {
        val h = normalizedHue(hue)
        fun f(n: Double): Double {
            val k = (n + h / 30) % 12
            val a = saturation * min(lightness, 1 - lightness)
            return lightness - a * max(-1.0, minOf(k - 3, 9 - k, 1.0))
        }
        return Rgba(f(0.0), f(8.0), f(4.0), alpha)
    }

    fun fromHwb(hue: Double, white: Double, black: Double, alpha: Double): Rgba {
        if (white + black >= 1) {
            val gray = white / (white + black)
            return Rgba(gray, gray, gray, alpha)
        }
        val pure = fromHsl(hue, 1.0, 0.5, alpha)
        fun f(c: Double) = c * (1 - white - black) + white
        return Rgba(f(pure.r), f(pure.g), f(pure.b), alpha)
    }

    /** A hue in [0, 360). Not finite gives 0. */
    fun normalizedHue(h: Double): Double {
        if (!h.isFinite()) return 0.0
        val r = h % 360
        return if (r < 0) r + 360 else r
    }
}

/** CSS Color 5's color-mix(): premultiplied by alpha. */
internal object ColorMix {
    enum class Space { Srgb, SrgbLinear, Oklab, Oklch }
    enum class Hue { Shorter, Longer, Increasing, Decreasing }

    /** Chroma below this has no hue (CSS Color 4: the hue is powerless). */
    private const val ACHROMATIC = 1e-6

    /** Mixes two colours with their fractions, which sum to 1. */
    fun mix(space: Space, method: Hue, c1: Rgba, p1: Double, c2: Rgba, p2: Double): Rgba {
        val alpha = c1.a * p1 + c2.a * p2
        fun blend(x1: Double, x2: Double): Double {
            val premultiplied = x1 * c1.a * p1 + x2 * c2.a * p2
            return if (alpha == 0.0) x1 * p1 + x2 * p2 else premultiplied / alpha
        }
        return when (space) {
            Space.Srgb -> Rgba(blend(c1.r, c2.r), blend(c1.g, c2.g), blend(c1.b, c2.b), alpha)
            Space.SrgbLinear -> ColorSpaces.fromLinearSrgb(
                blend(ColorSpaces.toLinear(c1.r), ColorSpaces.toLinear(c2.r)),
                blend(ColorSpaces.toLinear(c1.g), ColorSpaces.toLinear(c2.g)),
                blend(ColorSpaces.toLinear(c1.b), ColorSpaces.toLinear(c2.b)), alpha,
            )
            Space.Oklab -> {
                val a = ColorSpaces.toOklab(c1)
                val b = ColorSpaces.toOklab(c2)
                ColorSpaces.fromOklab(blend(a[0], b[0]), blend(a[1], b[1]), blend(a[2], b[2]), alpha)
            }
            Space.Oklch -> {
                val a = ColorSpaces.toOklab(c1)
                val b = ColorSpaces.toOklab(c2)
                val chroma1 = sqrt(a[1] * a[1] + a[2] * a[2])
                val chroma2 = sqrt(b[1] * b[1] + b[2] * b[2])
                // A powerless hue is missing, and takes the other colour's.
                var h1: Double? = if (chroma1 < ACHROMATIC) null else ColorSpaces.normalizedHue(atan2(a[2], a[1]) * 180 / PI)
                var h2: Double? = if (chroma2 < ACHROMATIC) null else ColorSpaces.normalizedHue(atan2(b[2], b[1]) * 180 / PI)
                if (h1 == null) h1 = h2
                if (h2 == null) h2 = h1
                val l = blend(a[0], b[0])
                val c = blend(chroma1, chroma2)
                var x = h1 ?: return ColorSpaces.fromOklab(l, 0.0, 0.0, alpha)
                var y = h2 ?: return ColorSpaces.fromOklab(l, 0.0, 0.0, alpha)
                when (method) {
                    Hue.Shorter -> if (y - x > 180) x += 360 else if (y - x < -180) y += 360
                    Hue.Longer -> if (0 < y - x && y - x < 180) x += 360 else if (-180 < y - x && y - x <= 0) y += 360
                    Hue.Increasing -> if (y < x) y += 360
                    Hue.Decreasing -> if (x < y) x += 360
                }
                val h = (x * p1 + y * p2) * PI / 180
                ColorSpaces.fromOklab(l, c * cos(h), c * sin(h), alpha)
            }
        }
    }
}

/** Reads one CSS colour value, by code points; CSS keywords and function names are ASCII, case-insensitive. */
private class CssColorParser(text: String) {
    private sealed interface Token {
        data class Number(val v: Double) : Token
        data class Percentage(val v: Double) : Token
        data class Dimension(val v: Double, val unit: String) : Token
        data class Ident(val name: String) : Token
        data class Hash(val name: String) : Token
        data object Comma : Token
        data object Slash : Token

        /** A function: its lowercased name and its arguments' tokens. */
        data class Function(val name: String, val args: List<Token>) : Token
    }

    private val cps: IntArray = text.codePoints().toArray()
    private var at = 0
    private var depth = 0

    fun parseWhole(): CssPaint? {
        val tokens = tokenize() ?: return null
        if (tokens.size != 1) return null
        val result = paint(tokens[0])
        // Huge channels can overflow a conversion: such a value is no colour.
        if (result is CssPaint.Solid && !result.color.isFinite) return null
        return result
    }

    // ---- Tokens ----

    private fun peek(offset: Int = 0): Int? = cps.getOrNull(at + offset)

    private fun isSpace(c: Int) = c == ' '.code || c == '\t'.code || c == '\n'.code || c == '\r'.code || c == 0x0C
    private fun isDigit(c: Int) = c in '0'.code..'9'.code
    private fun isNameStart(c: Int) = c in 'A'.code..'Z'.code || c in 'a'.code..'z'.code || c == '_'.code || c >= 0x80
    private fun isName(c: Int) = isNameStart(c) || isDigit(c) || c == '-'.code

    /** The tokens up to the end, or up to the `)` closing the current function (consumed); null on anything unknown. */
    private fun tokenize(): List<Token>? {
        val tokens = ArrayList<Token>()
        while (true) {
            val s = peek() ?: break
            when {
                isSpace(s) -> at++
                s == '/'.code && peek(1) == '*'.code -> {
                    at += 2
                    while (peek() != null && !(peek() == '*'.code && peek(1) == '/'.code)) at++
                    if (peek() != null) at += 2
                }
                s == ')'.code -> {
                    if (depth <= 0) return null
                    at++
                    return tokens
                }
                s == ','.code -> { at++; tokens.add(Token.Comma) }
                s == '/'.code -> { at++; tokens.add(Token.Slash) }
                s == '#'.code -> {
                    at++
                    val name = readName()
                    if (name.isEmpty()) return null
                    tokens.add(Token.Hash(name))
                }
                startsNumber() -> tokens.add(readNumeric() ?: return null)
                startsIdent() -> {
                    val name = readName().asciiLowercase()
                    if (peek() == '('.code) {
                        at++
                        if (depth >= MAX_DEPTH) return null
                        depth++
                        val args = tokenize() ?: return null
                        depth--
                        tokens.add(Token.Function(name, args))
                    } else {
                        tokens.add(Token.Ident(name))
                    }
                }
                else -> return null
            }
        }
        // The end closes any open function, as in CSS.
        return tokens
    }

    private fun startsIdent(): Boolean {
        val s = peek() ?: return false
        if (isNameStart(s)) return true
        val next = peek(1)
        return s == '-'.code && next != null && (isNameStart(next) || next == '-'.code)
    }

    private fun startsNumber(): Boolean {
        val s = peek() ?: return false
        if (isDigit(s)) return true
        val n = peek(1)
        if (s == '.'.code) return n != null && isDigit(n)
        if (s == '+'.code || s == '-'.code) {
            if (n != null && isDigit(n)) return true
            val d = peek(2)
            if (n == '.'.code && d != null && isDigit(d)) return true
        }
        return false
    }

    private fun readName(): String {
        val out = StringBuilder()
        while (true) {
            val s = peek() ?: break
            if (!isName(s)) break
            out.appendCodePoint(s)
            at++
        }
        return out.toString()
    }

    private fun readNumeric(): Token? {
        val text = StringBuilder()
        peek()?.let { if (it == '+'.code || it == '-'.code) { text.appendCodePoint(it); at++ } }
        while (peek()?.let(::isDigit) == true) { text.appendCodePoint(cps[at]); at++ }
        if (peek() == '.'.code && peek(1)?.let(::isDigit) == true) {
            text.append('.'); at++
            while (peek()?.let(::isDigit) == true) { text.appendCodePoint(cps[at]); at++ }
        }
        val e = peek()
        if (e == 'e'.code || e == 'E'.code) {
            var offset = 1
            val sign = peek(1)
            if (sign == '+'.code || sign == '-'.code) offset = 2
            if (peek(offset)?.let(::isDigit) == true) {
                for (i in 0 until offset) peek(i)?.let(text::appendCodePoint)
                at += offset
                while (peek()?.let(::isDigit) == true) { text.appendCodePoint(cps[at]); at++ }
            }
        }
        val value = text.toString().toDoubleOrNull()?.takeIf { it.isFinite() } ?: return null
        if (peek() == '%'.code) { at++; return Token.Percentage(value) }
        if (startsIdent()) return Token.Dimension(value, readName().asciiLowercase())
        return Token.Number(value)
    }

    // ---- Values ----

    private fun paint(token: Token): CssPaint? = when (token) {
        is Token.Hash -> hex(token.name)?.let(CssPaint::Solid)
        is Token.Ident -> when (token.name) {
            "currentcolor" -> CssPaint.CurrentColor
            "transparent" -> CssPaint.Solid(Rgba(0.0, 0.0, 0.0, 0.0))
            else -> NAMED_COLORS[token.name]?.let { CssPaint.Solid(Rgba.hex(it)) }
        }
        is Token.Function ->
            (if (token.name == "color-mix") mix(token.args) else colorFunction(token.name, token.args))?.let(CssPaint::Solid)
        else -> null
    }

    private fun hex(digits: String): Rgba? {
        val values = ArrayList<Double>()
        for (ch in digits) values.add((ch.digitToIntOrNull(16)?.takeIf { ch.code < 0x80 } ?: return null).toDouble())
        return when (values.size) {
            3, 4 -> {
                val c = values.map { (it * 16 + it) / 255 }
                Rgba(c[0], c[1], c[2], if (c.size == 4) c[3] else 1.0)
            }
            6, 8 -> {
                val c = (values.indices step 2).map { (values[it] * 16 + values[it + 1]) / 255 }
                Rgba(c[0], c[1], c[2], if (c.size == 4) c[3] else 1.0)
            }
            else -> null
        }
    }

    private sealed interface Arg {
        data class Num(val v: Double) : Arg
        data class Pct(val v: Double) : Arg
        data class Angle(val v: Double) : Arg
        data object None : Arg
    }

    private class Channels(val args: List<Arg>, val alpha: Arg?, val legacy: Boolean)

    private fun arg(t: Token): Arg? = when (t) {
        is Token.Number -> Arg.Num(t.v)
        is Token.Percentage -> Arg.Pct(t.v)
        is Token.Dimension -> when (t.unit) {
            "deg" -> Arg.Angle(t.v)
            "rad" -> Arg.Angle(t.v * 180 / PI)
            "grad" -> Arg.Angle(t.v * 0.9)
            "turn" -> Arg.Angle(t.v * 360)
            else -> null
        }
        Token.Ident("none") -> Arg.None
        else -> null
    }

    /** A colour function's three channels and alpha, and whether they were written the legacy way (commas). */
    private fun channels(tokens: List<Token>, legacyAllowed: Boolean): Channels? {
        if (Token.Comma in tokens) {
            if (!legacyAllowed || (tokens.size != 5 && tokens.size != 7)) return null
            val args = ArrayList<Arg>()
            for ((i, t) in tokens.withIndex()) {
                if (i % 2 == 1) { if (t != Token.Comma) return null; continue }
                val a = arg(t) ?: return null
                if (a == Arg.None) return null
                args.add(a)
            }
            return Channels(args.take(3), if (args.size == 4) args[3] else null, true)
        }
        var parts = tokens
        var alpha: Arg? = null
        val slash = parts.indexOf(Token.Slash)
        if (slash >= 0) {
            if (slash != parts.size - 2) return null
            alpha = arg(parts.last()) ?: return null
            parts = parts.take(slash)
        }
        if (parts.size != 3) return null
        return Channels(parts.map { arg(it) ?: return null }, alpha, false)
    }

    private fun alphaValue(a: Arg?): Double? = when (a) {
        null -> 1.0
        is Arg.Num -> a.v.coerceIn(0.0, 1.0)
        is Arg.Pct -> (a.v / 100).coerceIn(0.0, 1.0)
        Arg.None -> 0.0
        is Arg.Angle -> null
    }

    /** A number or percentage, a percentage scaled so 100% is [full]. */
    private fun amount(a: Arg, full: Double): Double? = when (a) {
        is Arg.Num -> a.v
        is Arg.Pct -> a.v / 100 * full
        Arg.None -> 0.0
        is Arg.Angle -> null
    }

    private fun hue(a: Arg): Double? = when (a) {
        is Arg.Num -> a.v
        is Arg.Angle -> a.v
        Arg.None -> 0.0
        is Arg.Pct -> null
    }

    private fun colorFunction(name: String, tokens: List<Token>): Rgba? {
        val ch = channels(tokens, legacyAllowed = name in setOf("rgb", "rgba", "hsl", "hsla")) ?: return null
        val alpha = alphaValue(ch.alpha) ?: return null
        val (a0, a1, a2) = ch.args
        return when (name) {
            "rgb", "rgba" -> {
                // Legacy syntax: all numbers or all percentages.
                if (ch.legacy) {
                    val percents = ch.args.count { it is Arg.Pct }
                    if (percents != 0 && percents != 3) return null
                }
                val c = ch.args.map { ((amount(it, 255.0) ?: return null) / 255).coerceIn(0.0, 1.0) }
                Rgba(c[0], c[1], c[2], alpha)
            }
            "hsl", "hsla" -> {
                if (ch.legacy && (a1 !is Arg.Pct || a2 !is Arg.Pct)) return null
                val h = hue(a0) ?: return null
                val s = amount(a1, 100.0) ?: return null
                val l = amount(a2, 100.0) ?: return null
                ColorSpaces.fromHsl(h, (s / 100).coerceIn(0.0, 1.0), (l / 100).coerceIn(0.0, 1.0), alpha)
            }
            "hwb" -> {
                val h = hue(a0) ?: return null
                val w = amount(a1, 100.0) ?: return null
                val b = amount(a2, 100.0) ?: return null
                ColorSpaces.fromHwb(h, (w / 100).coerceIn(0.0, 1.0), (b / 100).coerceIn(0.0, 1.0), alpha)
            }
            "lab" -> {
                val l = amount(a0, 100.0) ?: return null
                val a = amount(a1, 125.0) ?: return null
                val b = amount(a2, 125.0) ?: return null
                ColorSpaces.fromLab(l.coerceIn(0.0, 100.0), a, b, alpha)
            }
            "lch" -> {
                val l = amount(a0, 100.0) ?: return null
                val c = amount(a1, 150.0) ?: return null
                val h = hue(a2) ?: return null
                val r = ColorSpaces.normalizedHue(h) * PI / 180
                val chroma = max(0.0, c)
                ColorSpaces.fromLab(l.coerceIn(0.0, 100.0), chroma * cos(r), chroma * sin(r), alpha)
            }
            "oklab" -> {
                val l = amount(a0, 1.0) ?: return null
                val a = amount(a1, 0.4) ?: return null
                val b = amount(a2, 0.4) ?: return null
                ColorSpaces.fromOklab(l.coerceIn(0.0, 1.0), a, b, alpha)
            }
            "oklch" -> {
                val l = amount(a0, 1.0) ?: return null
                val c = amount(a1, 0.4) ?: return null
                val h = hue(a2) ?: return null
                Rgba.oklch(l.coerceIn(0.0, 1.0), max(0.0, c), h, alpha)
            }
            else -> null
        }
    }

    /** `color-mix(in <space> [<method> hue], <color> [<p>%], <color> [<p>%])`. */
    private fun mix(tokens: List<Token>): Rgba? {
        val parts = ArrayList<List<Token>>()
        var current = ArrayList<Token>()
        for (t in tokens) if (t == Token.Comma) { parts.add(current); current = ArrayList() } else current.add(t)
        parts.add(current)
        if (parts.size != 3 || parts[0].firstOrNull() != Token.Ident("in")) return null
        val spaceWords = parts[0].drop(1)
        val space = when (spaceWords.firstOrNull()) {
            Token.Ident("srgb") -> ColorMix.Space.Srgb
            Token.Ident("srgb-linear") -> ColorMix.Space.SrgbLinear
            Token.Ident("oklab") -> ColorMix.Space.Oklab
            Token.Ident("oklch") -> ColorMix.Space.Oklch
            else -> return null
        }
        var method = ColorMix.Hue.Shorter
        val rest = spaceWords.drop(1)
        if (rest.isNotEmpty()) {
            if (space != ColorMix.Space.Oklch || rest.size != 2 || rest[1] != Token.Ident("hue")) return null
            method = when (rest[0]) {
                Token.Ident("shorter") -> ColorMix.Hue.Shorter
                Token.Ident("longer") -> ColorMix.Hue.Longer
                Token.Ident("increasing") -> ColorMix.Hue.Increasing
                Token.Ident("decreasing") -> ColorMix.Hue.Decreasing
                else -> return null
            }
        }
        fun side(part: List<Token>): Pair<Rgba, Double?>? {
            var percent: Double? = null
            val color = ArrayList<Token>()
            for (t in part) {
                if (t is Token.Percentage) {
                    if (percent != null || t.v < 0 || t.v > 100) return null
                    percent = t.v
                } else {
                    color.add(t)
                }
            }
            if (color.size != 1) return null
            val c = paint(color[0]) as? CssPaint.Solid ?: return null
            return c.color to percent
        }
        val (c1, q1) = side(parts[1]) ?: return null
        val (c2, q2) = side(parts[2]) ?: return null
        var p1 = q1 ?: (q2?.let { 100 - it } ?: 50.0)
        var p2 = q2 ?: (100 - p1)
        val sum = p1 + p2
        if (sum <= 0) return null
        val multiplier = if (sum < 100) sum / 100 else 1.0
        p1 /= sum
        p2 /= sum
        val mixed = ColorMix.mix(space, method, c1, p1, c2, p2)
        return mixed.copy(a = mixed.a * multiplier)
    }

    companion object {
        /** How deep color-mix() may nest. */
        const val MAX_DEPTH = 16
    }
}

/** ASCII capitals lowered; anything else as it is (CSS keywords are ASCII case-insensitive). */
internal fun String.asciiLowercase(): String = buildString(length) {
    for (ch in this@asciiLowercase) append(if (ch in 'A'..'Z') ch + 32 else ch)
}

/** CSS Color 4's named colours. */
private val NAMED_COLORS: Map<String, Int> = mapOf(
    "aliceblue" to 0xf0f8ff, "antiquewhite" to 0xfaebd7, "aqua" to 0x00ffff, "aquamarine" to 0x7fffd4,
    "azure" to 0xf0ffff, "beige" to 0xf5f5dc, "bisque" to 0xffe4c4, "black" to 0x000000,
    "blanchedalmond" to 0xffebcd, "blue" to 0x0000ff, "blueviolet" to 0x8a2be2, "brown" to 0xa52a2a,
    "burlywood" to 0xdeb887, "cadetblue" to 0x5f9ea0, "chartreuse" to 0x7fff00, "chocolate" to 0xd2691e,
    "coral" to 0xff7f50, "cornflowerblue" to 0x6495ed, "cornsilk" to 0xfff8dc, "crimson" to 0xdc143c,
    "cyan" to 0x00ffff, "darkblue" to 0x00008b, "darkcyan" to 0x008b8b, "darkgoldenrod" to 0xb8860b,
    "darkgray" to 0xa9a9a9, "darkgreen" to 0x006400, "darkgrey" to 0xa9a9a9, "darkkhaki" to 0xbdb76b,
    "darkmagenta" to 0x8b008b, "darkolivegreen" to 0x556b2f, "darkorange" to 0xff8c00, "darkorchid" to 0x9932cc,
    "darkred" to 0x8b0000, "darksalmon" to 0xe9967a, "darkseagreen" to 0x8fbc8f, "darkslateblue" to 0x483d8b,
    "darkslategray" to 0x2f4f4f, "darkslategrey" to 0x2f4f4f, "darkturquoise" to 0x00ced1, "darkviolet" to 0x9400d3,
    "deeppink" to 0xff1493, "deepskyblue" to 0x00bfff, "dimgray" to 0x696969, "dimgrey" to 0x696969,
    "dodgerblue" to 0x1e90ff, "firebrick" to 0xb22222, "floralwhite" to 0xfffaf0, "forestgreen" to 0x228b22,
    "fuchsia" to 0xff00ff, "gainsboro" to 0xdcdcdc, "ghostwhite" to 0xf8f8ff, "gold" to 0xffd700,
    "goldenrod" to 0xdaa520, "gray" to 0x808080, "green" to 0x008000, "greenyellow" to 0xadff2f,
    "grey" to 0x808080, "honeydew" to 0xf0fff0, "hotpink" to 0xff69b4, "indianred" to 0xcd5c5c,
    "indigo" to 0x4b0082, "ivory" to 0xfffff0, "khaki" to 0xf0e68c, "lavender" to 0xe6e6fa,
    "lavenderblush" to 0xfff0f5, "lawngreen" to 0x7cfc00, "lemonchiffon" to 0xfffacd, "lightblue" to 0xadd8e6,
    "lightcoral" to 0xf08080, "lightcyan" to 0xe0ffff, "lightgoldenrodyellow" to 0xfafad2, "lightgray" to 0xd3d3d3,
    "lightgreen" to 0x90ee90, "lightgrey" to 0xd3d3d3, "lightpink" to 0xffb6c1, "lightsalmon" to 0xffa07a,
    "lightseagreen" to 0x20b2aa, "lightskyblue" to 0x87cefa, "lightslategray" to 0x778899, "lightslategrey" to 0x778899,
    "lightsteelblue" to 0xb0c4de, "lightyellow" to 0xffffe0, "lime" to 0x00ff00, "limegreen" to 0x32cd32,
    "linen" to 0xfaf0e6, "magenta" to 0xff00ff, "maroon" to 0x800000, "mediumaquamarine" to 0x66cdaa,
    "mediumblue" to 0x0000cd, "mediumorchid" to 0xba55d3, "mediumpurple" to 0x9370db, "mediumseagreen" to 0x3cb371,
    "mediumslateblue" to 0x7b68ee, "mediumspringgreen" to 0x00fa9a, "mediumturquoise" to 0x48d1cc,
    "mediumvioletred" to 0xc71585, "midnightblue" to 0x191970, "mintcream" to 0xf5fffa, "mistyrose" to 0xffe4e1,
    "moccasin" to 0xffe4b5, "navajowhite" to 0xffdead, "navy" to 0x000080, "oldlace" to 0xfdf5e6,
    "olive" to 0x808000, "olivedrab" to 0x6b8e23, "orange" to 0xffa500, "orangered" to 0xff4500,
    "orchid" to 0xda70d6, "palegoldenrod" to 0xeee8aa, "palegreen" to 0x98fb98, "paleturquoise" to 0xafeeee,
    "palevioletred" to 0xdb7093, "papayawhip" to 0xffefd5, "peachpuff" to 0xffdab9, "peru" to 0xcd853f,
    "pink" to 0xffc0cb, "plum" to 0xdda0dd, "powderblue" to 0xb0e0e6, "purple" to 0x800080,
    "rebeccapurple" to 0x663399, "red" to 0xff0000, "rosybrown" to 0xbc8f8f, "royalblue" to 0x4169e1,
    "saddlebrown" to 0x8b4513, "salmon" to 0xfa8072, "sandybrown" to 0xf4a460, "seagreen" to 0x2e8b57,
    "seashell" to 0xfff5ee, "sienna" to 0xa0522d, "silver" to 0xc0c0c0, "skyblue" to 0x87ceeb,
    "slateblue" to 0x6a5acd, "slategray" to 0x708090, "slategrey" to 0x708090, "snow" to 0xfffafa,
    "springgreen" to 0x00ff7f, "steelblue" to 0x4682b4, "tan" to 0xd2b48c, "teal" to 0x008080,
    "thistle" to 0xd8bfd8, "tomato" to 0xff6347, "turquoise" to 0x40e0d0, "violet" to 0xee82ee,
    "wheat" to 0xf5deb3, "white" to 0xffffff, "whitesmoke" to 0xf5f5f5, "yellow" to 0xffff00,
    "yellowgreen" to 0x9acd32,
)
