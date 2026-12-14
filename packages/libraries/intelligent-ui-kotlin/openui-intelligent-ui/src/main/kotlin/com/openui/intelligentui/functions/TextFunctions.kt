// Text: formatting and string edits. Upstream's lib/functions/text.ts, in its order. Kotlin strings
// are UTF-16 like JavaScript's, so lengths, slices and splits count the same code units.
package com.openui.intelligentui.functions

import com.openui.intelligentui.JsWhitespace
import com.openui.annotations.OpenUIFunction
import com.openui.lang.OpenUIValue
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.truncate

// `string | number` (Pad's value, a date, a row key).
public sealed interface TextOrNumber {
    @JvmInline public value class Text(public val v: String) : TextOrNumber

    @JvmInline public value class Num(public val v: Double) : TextOrNumber
}

// Format's kinds.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class FormatKind { number, currency, percent, compact }

// Duration's styles.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class DurationStyle { short, clock }

/** Number as text: "number" 12,345.6, "currency" $12,345.68 (currency is a code like "EUR"), "percent" 45 -> 45%, "compact" 1.2M ($1.2M with a currency) */
@OpenUIFunction
internal fun format(value: Double, kind: FormatKind? = null, decimals: Double? = null, currency: String? = null): String {
    val compact = kind == FormatKind.compact
    // decimals caps the digits; only currency pads to it, so 600 never reads "600.0".
    val places = decimals?.let { truncate(it).coerceIn(0.0, 10.0).toInt() } ?: if (compact || kind == FormatKind.percent) 1 else 2
    val amount = FormatAmount(value, places, padded = kind == FormatKind.currency, compact = compact)
    val usesCurrency = kind == FormatKind.currency || (compact && !currency.isNullOrEmpty())
    val prefix = if (usesCurrency) amount.currencyPrefix(currency ?: "USD") else ""
    return amount.sign + prefix + amount.text + if (kind == FormatKind.percent) "%" else ""
}

/** Joins the items (or their field) into text with sep (default ", "), skipping nulls */
@OpenUIFunction
internal fun join(list: List<OpenUIValue>, sep: String? = null, field: String? = null): String {
    val reader = FieldReader(field ?: "", methods = true)
    return list.mapNotNull { item -> reader.read(item)?.takeUnless { it.isNull } }
        .joinToString(sep ?: ", ") { if (it.isPrimitive()) jsString(it) else it.toJson() }
}

/** Count and word: @Plural(1, "guest") is "1 guest", 3 gives "3 guests"; plural defaults to word + "s" */
@OpenUIFunction
internal fun plural(n: Double, word: String, plural: String? = null): String =
    localeNumber(n) + " " + if (abs(n) == 1.0) word else plural ?: (word + "s")

/** Pads the start of value to length with char (default "0"), e.g. 7 -> "07" */
@OpenUIFunction
internal fun pad(value: TextOrNumber, length: Double, char: String? = null): String {
    val text = when (value) {
        is TextOrNumber.Text -> value.v
        is TextOrNumber.Num -> jsText(value.v)
    }
    val missing = truncate(length).coerceIn(0.0, 1000.0).toInt() - text.length
    if (missing <= 0) return text
    // padStart repeats the fill and cuts the last copy short.
    val fill = char?.takeIf { it.isNotEmpty() } ?: "0"
    val out = StringBuilder(missing + text.length)
    while (out.length < missing) out.append(fill, 0, minOf(fill.length, missing - out.length))
    return out.append(text).toString()
}

/** Text in upper case */
@OpenUIFunction
internal fun upper(text: String): String = text.uppercase()

/** Text in lower case */
@OpenUIFunction
internal fun lower(text: String): String = text.lowercase()

/** Text without spaces at the start and end */
@OpenUIFunction
internal fun trim(text: String): String = text.jsTrim()

/** Each word with a capital first letter, e.g. "new york" is "New York" */
@OpenUIFunction
internal fun capitalize(text: String): String {
    // /(^|[\s\-(/"])(\p{L})/gu: a letter at the start or after a space, -, (, / or ".
    val out = StringBuilder(text.length)
    var atStart = true
    var i = 0
    while (i < text.length) {
        val cp = text.codePointAt(i)
        val unit = String(Character.toChars(cp))
        out.append(if (atStart && Character.isLetter(cp)) unit.uppercase() else unit)
        atStart = cp == '-'.code || cp == '('.code || cp == '/'.code || cp == '"'.code || (cp < 0x10000 && JsWhitespace.isWhitespace(cp.toChar()))
        i += Character.charCount(cp)
    }
    return out.toString()
}

/** List of the parts of text between sep (default ","), each trimmed, empty parts dropped, e.g. @Split("a, b,,c") is ["a", "b", "c"] */
@OpenUIFunction
internal fun split(text: String, sep: String? = null): List<String> {
    val separator = sep ?: ","
    // split("") gives the code units; trimming drops the white space ones.
    val parts = if (separator.isEmpty()) text.filterNot(JsWhitespace::isWhitespace).map(Char::toString)
    else text.split(separator).map { it.jsTrim() }.filter { it.isNotEmpty() }
    if (parts.size > MAX_ITEMS) tooMany()
    return parts
}

/** Text with every find replaced by replacement */
@OpenUIFunction
internal fun replace(text: String, find: String, replacement: String): String =
    if (find.isEmpty()) text else text.replace(find, replacement)

/** Seconds as text: "short" 1h 20m, 4m 05s, 45s (default); "clock" 1:20:00, 4:05 */
@OpenUIFunction
internal fun duration(seconds: Double, style: DurationStyle? = null): String {
    val sign = if (seconds < 0) "-" else ""
    val total = jsRound(abs(seconds))
    val h = floor(total / 3600)
    val m = (total % 3600 / 60).toInt()
    val s = (total % 60).toInt()
    fun two(n: Int) = n.toString().padStart(2, '0')
    if (style == DurationStyle.clock) return sign + if (h != 0.0) "${jsText(h)}:${two(m)}:${two(s)}" else "$m:${two(s)}"
    if (h != 0.0) return "$sign${jsText(h)}h" + if (m != 0) " ${m}m" else ""
    if (m != 0) return "$sign${m}m" + if (s != 0) " ${two(s)}s" else ""
    return "$sign${s}s"
}

/** value, or fallback when value is null, "" or not a number, e.g. an empty number input: @Default($weight, 0) */
@OpenUIFunction
internal fun default(value: OpenUIValue? = null, fallback: OpenUIValue): OpenUIValue = when {
    value == null || value.isNull -> fallback
    value.stringOrNull() == "" -> fallback
    value.numberOrNull()?.isNaN() == true -> fallback
    else -> value
}
