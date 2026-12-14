// The model's prop values as the drawing reads them: upstream's shared/props.ts, rule for rule. A
// Color is a token or a raw CSS colour that passes upstream's guard; a Length is px or one of
// upstream's CSS lengths; a Radius is "sm" to "xl", "full" or px; gap and padding count 4px steps.
// Anything else is dropped, as upstream drops it. A CSS px is a dp.
//
// The runtime already decodes each prop to its declared type (OIUColor is a string, OIULength a number
// or a string, OIURadius a word or a number, gap and padding a Double), so a value of another type
// never reaches these rules. The pure rules here are what the fixture tests check; the theme turns
// them into Compose values (IntelligentTheme.fg/bg/radius, space(), Modifier.oiuWidth/oiuHeight).
package com.openui.intelligentui

import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.pow

// ---- Colours ----

/** The colour tokens a Color may name, by their names in upstream's shared/tokens.ts. */
internal enum class ColorToken {
    ink, muted, faint, canvas, surface, surfaceStrong, border,
    info, success, warning, danger, purple, pink,
    infoSoft, successSoft, warningSoft, dangerSoft, purpleSoft, pinkSoft,
    chart1, chart2, chart3, chart4, chart5, chart6,
}

/** The text the model wrote. */
internal val OIUColor.text: String get() = when (this) { is OIUColor.Value -> v }

/** A Color prop that passed upstream's rules: a token, or raw CSS (which may still name no colour, as "banana"). */
internal sealed interface ColorValue {
    data class Token(val token: ColorToken) : ColorValue
    data class Css(val text: String) : ColorValue

    companion object {
        private val STATUS = listOf(
            Triple("info", ColorToken.info, ColorToken.infoSoft), Triple("success", ColorToken.success, ColorToken.successSoft),
            Triple("warning", ColorToken.warning, ColorToken.warningSoft), Triple("danger", ColorToken.danger, ColorToken.dangerSoft),
            Triple("purple", ColorToken.purple, ColorToken.purpleSoft), Triple("pink", ColorToken.pink, ColorToken.pinkSoft),
        )

        /** Upstream's FOREGROUND table. */
        private val FOREGROUND: Map<String, ColorToken> = buildMap {
            put("ink", ColorToken.ink); put("muted", ColorToken.muted); put("faint", ColorToken.faint)
            put("canvas", ColorToken.canvas); put("surface", ColorToken.surface)
            for ((name, token, _) in STATUS) put(name, token)
            listOf(ColorToken.chart1, ColorToken.chart2, ColorToken.chart3, ColorToken.chart4, ColorToken.chart5, ColorToken.chart6)
                .forEachIndexed { i, token -> put("chart${i + 1}", token) }
        }

        /** Upstream's BACKGROUND table: the foreground's plus surface-strong and border, each status as its soft tint. */
        private val BACKGROUND: Map<String, ColorToken> = buildMap {
            putAll(FOREGROUND)
            put("surface-strong", ColorToken.surfaceStrong)
            put("border", ColorToken.border)
            for ((name, _, soft) in STATUS) put(name, soft)
        }

        /**
         * The names every JavaScript object answers to: upstream's tables are plain objects, so
         * `FOREGROUND["toString"]` is a function, not a colour, and the prop gives none.
         */
        private val OBJECT_PROTOTYPE_KEYS = setOf(
            "constructor", "__proto__", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
            "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "toString", "valueOf",
        )

        /** Text, icon and stroke colours (upstream's `fg`). */
        fun foreground(text: String?): ColorValue? = text?.let { lookup(it, FOREGROUND) }

        /** Backgrounds, where status tokens are their soft tints (upstream's `bg`). */
        fun background(text: String?): ColorValue? = text?.let { lookup(it, BACKGROUND) }

        /** Whether [text] is one of the kit's background tokens, which follow the theme (upstream's `isColorToken`). */
        fun isToken(text: String): Boolean = text in BACKGROUND

        private fun lookup(text: String, table: Map<String, ColorToken>): ColorValue? {
            table[text]?.let { return Token(it) }
            if (text in OBJECT_PROTOTYPE_KEYS) return null
            val trimmed = JsWhitespace.trim(text)
            if (trimmed.isEmpty() || !CssGuard.isSafe(text)) return null
            return Css(trimmed)
        }
    }
}

/**
 * Upstream's `UNSAFE_CSS` guard: a model-written style value could otherwise load a resource
 * (`url(...)`) or break out of its declaration.
 *
 *     /(url|image|image-set|cross-fade|element|expression|paint|var|attr|env)\s*\(|@import|[\\;{}<>]/i
 */
internal object CssGuard {
    private val FUNCTIONS = listOf("url", "image", "image-set", "cross-fade", "element", "expression", "paint", "var", "attr", "env")
    private const val REFUSED = "\\;{}<>"

    fun isSafe(value: String): Boolean {
        // ASCII letters folded, as a non-Unicode JavaScript regular expression with `i` folds.
        val text = value.asciiLowercase()
        for (i in text.indices) {
            if (text[i] in REFUSED) return false
            if (text.startsWith("@import", i)) return false
            for (name in FUNCTIONS) {
                if (!text.startsWith(name, i)) continue
                var j = i + name.length
                while (j < text.length && JsWhitespace.isWhitespace(text[j].code)) j++
                if (j < text.length && text[j] == '(') return false
            }
        }
        return true
    }
}

/** JavaScript's whitespace, as `String.prototype.trim` and a regular expression's `\s` know it. */
internal object JsWhitespace {
    fun isWhitespace(c: Int): Boolean = when (c) {
        in 0x09..0x0D, 0x20, 0xA0, 0x1680, in 0x2000..0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true
        else -> false
    }

    fun isWhitespace(c: Char): Boolean = isWhitespace(c.code)

    fun trim(text: String): String {
        // Every JS whitespace is one UTF-16 unit, so trimming by char is trimming by code point.
        return text.trim { isWhitespace(it.code) }
    }
}

/** ECMAScript `Number(s)` for a string: trimmed, empty is 0, hex/octal/binary, Infinity, decimals. */
internal fun jsNumber(s0: String): Double {
    val s = JsWhitespace.trim(s0)
    if (s.isEmpty()) return 0.0
    if (s.length > 2 && s[0] == '0') {
        val radix = when (s[1]) {
            'x', 'X' -> 16
            'o', 'O' -> 8
            'b', 'B' -> 2
            else -> 0
        }
        if (radix != 0) {
            val digits = s.substring(2)
            if (digits.any { Character.digit(it, radix) < 0 || it.code > 0x7f }) return Double.NaN
            return java.math.BigInteger(digits, radix).toDouble()
        }
    }
    when (s) {
        "Infinity", "+Infinity" -> return Double.POSITIVE_INFINITY
        "-Infinity" -> return Double.NEGATIVE_INFINITY
    }
    if (!DECIMAL.matches(s)) return Double.NaN
    return s.toDoubleOrNull() ?: Double.NaN
}

private val DECIMAL = Regex("[+-]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][+-]?[0-9]+)?")

/**
 * A readable text colour on a model-chosen raw background (upstream's `contrastOn` in shared/color.ts):
 * `#0d0d0d` on a light hex or rgb() colour, white on a dark one; null for a token (it follows the theme)
 * or anything else (upstream reads only `#rgb`, `#rrggbb` and the integer channels at the start of rgb()/rgba()).
 */
internal fun onColor(background: String): Color? = onColorRgba(background)?.toColor()

internal fun onColorRgba(background: String): Rgba? {
    if (ColorValue.isToken(background)) return null
    val text = JsWhitespace.trim(background)
    val rgb: Rgba = if (text.startsWith("#")) {
        val digits = text.substring(1)
        if ((digits.length != 3 && digits.length != 6) || !digits.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) return null
        (CssPaint.parse(text) as? CssPaint.Solid)?.color ?: return null
    } else {
        val match = RGB_START.find(text) ?: return null
        val (r, g, b) = match.destructured
        Rgba((r.toDoubleOrNull() ?: return null) / 255, (g.toDoubleOrNull() ?: return null) / 255, (b.toDoubleOrNull() ?: return null) / 255)
    }
    fun linear(v: Double) = if (v <= 0.03928) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
    val luminance = 0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b)
    return Rgba.hex(if (luminance > 0.36) 0x0d0d0d else 0xffffff)
}

/** `^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)`, case-insensitive, with JavaScript's `\s` and ASCII digits. */
private val RGB_START = Regex(
    "^[rR][gG][bB][aA]?\\(${JS_SPACE}*([0-9]+)[$JS_SPACE_CLASS,]+([0-9]+)[$JS_SPACE_CLASS,]+([0-9]+)",
)
private const val JS_SPACE_CLASS = "\\u0009-\\u000D\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"
private const val JS_SPACE = "[$JS_SPACE_CLASS]"

// ---- Lengths ----

/**
 * A Length prop as upstream's `size` reads it: a number is px (negatives clamped to 0); a string of
 * digits is px; else digits with one of upstream's units, or `auto`, written exactly so (`12PX` and
 * `-12px` are dropped). Every unit is kept here so the rules can be tested; [resolve] turns it into
 * what Compose can draw.
 */
internal sealed interface CssLength {
    data class Px(val v: Double) : CssLength
    data class Percent(val v: Double) : CssLength
    data class Em(val v: Double) : CssLength
    data class Rem(val v: Double) : CssLength
    data class Vh(val v: Double) : CssLength
    data class Vw(val v: Double) : CssLength
    data class Fr(val v: Double) : CssLength
    data object Auto : CssLength

    companion object {
        fun of(value: OIULength?): CssLength? = when (value) {
            is OIULength.Px -> number(value.v)
            is OIULength.Css -> text(value.v)
            null -> null
        }

        /** A number: px, negatives clamped to 0. */
        fun number(n: Double): CssLength? = if (n.isFinite()) Px(maxOf(0.0, n)) else null

        /** A string: digits with one of upstream's units, or `auto`. */
        fun text(text: String): CssLength? {
            val trimmed = JsWhitespace.trim(text)
            if (trimmed == "auto") return Auto
            var i = 0
            while (i < trimmed.length && trimmed[i] in '0'..'9') i++
            if (i == 0) return null
            if (i + 1 < trimmed.length && trimmed[i] == '.' && trimmed[i + 1] in '0'..'9') {
                i++
                while (i < trimmed.length && trimmed[i] in '0'..'9') i++
            }
            // A length too long for a Double is the largest one, as a browser clamps a huge length.
            val n = trimmed.substring(0, i).toDouble().let { if (it.isFinite()) it else Double.MAX_VALUE }
            return when (trimmed.substring(i)) {
                "", "px" -> Px(n)
                "%" -> Percent(n)
                "em" -> Em(n)
                "rem" -> Rem(n)
                "vh" -> Vh(n)
                "vw" -> Vw(n)
                "fr" -> Fr(n)
                else -> null
            }
        }
    }
}

/**
 * A Length as Compose lays it out: a fixed size, a fraction of the parent ("%"), or [Auto] (the
 * content's own size). Upstream's `em`/`rem` are 16dp each (the CSS root size); `vh`, `vw` and `fr`
 * have no Compose equivalent here and are dropped (null), as an unknown value is.
 */
internal sealed interface ResolvedLength {
    data class Fixed(val dp: Dp) : ResolvedLength
    /** A fraction of the parent's size: 0.5 for "50%" (may exceed 1; the Modifier helpers clamp it). */
    data class Fraction(val fraction: Float) : ResolvedLength
    data object Auto : ResolvedLength
}

/** The Compose size of a Length prop, or null when upstream would drop it or Compose has no equivalent. */
internal fun OIULength?.resolve(): ResolvedLength? = when (val l = CssLength.of(this)) {
    is CssLength.Px -> ResolvedLength.Fixed(l.v.toDp())
    is CssLength.Em -> ResolvedLength.Fixed((l.v * 16).toDp())
    is CssLength.Rem -> ResolvedLength.Fixed((l.v * 16).toDp())
    is CssLength.Percent -> ResolvedLength.Fraction((l.v / 100).toFloat())
    CssLength.Auto -> ResolvedLength.Auto
    is CssLength.Vh, is CssLength.Vw, is CssLength.Fr, null -> null
}

/** Sizes past this are clamped: Compose constraints cannot hold an arbitrarily large size. */
internal val MAX_LENGTH: Dp = 100_000.dp

private fun Double.toDp(): Dp = minOf(this, MAX_LENGTH.value.toDouble()).toFloat().dp

/** Sets the width from a Length prop: fixed, a fraction of the parent, or left alone for auto and null. */
internal fun Modifier.oiuWidth(length: OIULength?): Modifier = when (val l = length.resolve()) {
    is ResolvedLength.Fixed -> width(l.dp)
    is ResolvedLength.Fraction -> fillMaxWidth(l.fraction.coerceIn(0f, 1f))
    ResolvedLength.Auto, null -> this
}

/** Sets the height from a Length prop: fixed, a fraction of a bounded parent, or left alone for auto and null. */
internal fun Modifier.oiuHeight(length: OIULength?): Modifier = when (val l = length.resolve()) {
    is ResolvedLength.Fixed -> height(l.dp)
    is ResolvedLength.Fraction -> fillMaxHeight(l.fraction.coerceIn(0f, 1f))
    ResolvedLength.Auto, null -> this
}

// ---- Spacing and radii ----

/**
 * Gap and padding (upstream's `space`): a number of 4dp steps, negatives clamped to 0; null for null,
 * and for a value that is not finite (a browser drops the non-length "Infinitypx").
 */
internal fun space(steps: Double?): Dp? = spacePx(steps)?.toDp()

/** [space] before it becomes a Dp: upstream's px, unclamped (for the rule's tests). */
internal fun spacePx(steps: Double?): Double? {
    val n = steps?.takeIf { it.isFinite() } ?: return null
    val px = maxOf(0.0, n) * 4
    return px.takeIf { it.isFinite() }
}

/** The radius words that name the theme's radii. */
internal enum class RadiusToken { sm, md, lg, xl }

/**
 * A Radius prop (upstream's `radius`): "sm" to "xl" name the theme's radii, "full" is 999px, a number
 * is a Length's px (negatives clamped to 0).
 */
internal sealed interface RadiusValue {
    data class Token(val token: RadiusToken) : RadiusValue
    data class Px(val v: Double) : RadiusValue

    companion object {
        fun of(value: OIURadius?): RadiusValue? = when (value) {
            is OIURadius.Word -> when (value.v) {
                OIURadiusWord.sm -> Token(RadiusToken.sm)
                OIURadiusWord.md -> Token(RadiusToken.md)
                OIURadiusWord.lg -> Token(RadiusToken.lg)
                OIURadiusWord.xl -> Token(RadiusToken.xl)
                OIURadiusWord.full -> Px(999.0)
            }
            is OIURadius.Px -> (CssLength.number(value.v) as? CssLength.Px)?.let { Px(it.v) }
            null -> null
        }
    }
}
