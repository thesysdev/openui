package dev.openui.lang

/**
 * The one nesting budget (native; lang-core has none and overflows the JS stack instead).
 *
 * One unit is one level of recursion over a container: an AST node with children, an array, an
 * object or an element, or one statement-reference hop. A leaf has height 0 and a container
 * `1 + max(children)`. Every recursive walk carries its depth from its caller (only public entry
 * points start at 0) and the only check is [fits]. Past the limit the deeper part becomes null and
 * a structured `depth-limit` diagnostic is reported: by the parser once per statement (with its id),
 * at runtime once per evaluation pass per prop.
 */
public const val NESTING_LIMIT: Int = 128

/**
 * The longest string the library produces, in UTF-16 code units (concatenation, `String(x)`, JSON,
 * cache keys, serialization). Past it the producer reports `size-limit`.
 */
public const val MAX_STRING_LENGTH: Int = 1 shl 24

/** The one inequality of the budget: a part of height `height` placed at `depth` stays within it. */
internal fun fits(depth: Int, height: Int): Boolean = depth + height <= NESTING_LIMIT

/** Message of the `depth-limit` diagnostic. */
internal const val DEPTH_LIMIT_MESSAGE: String =
    "Nesting exceeds the supported depth ($NESTING_LIMIT levels); the deeper part is null"

/** Message of the `size-limit` diagnostic. */
internal const val SIZE_LIMIT_MESSAGE: String =
    "A produced string exceeds the supported length ($MAX_STRING_LENGTH UTF-16 units)"

/**
 * A produced string would pass [MAX_STRING_LENGTH]. Caught where lang-core catches evaluation
 * errors; public encoders turn it into [OpenUIException] with code `size-limit`. No stack trace.
 */
internal class SizeLimitExceeded : RuntimeException(SIZE_LIMIT_MESSAGE) {
    // No stack trace (control flow); the 4-argument constructor needs API 24.
    override fun fillInStackTrace(): Throwable = this
}

/** Appends `s` to `sb`, or throws [SizeLimitExceeded] when the result would be too long. */
internal fun appendBounded(sb: StringBuilder, s: CharSequence) {
    if (sb.length.toLong() + s.length > MAX_STRING_LENGTH) throw SizeLimitExceeded()
    sb.append(s)
}

/** Appends one char under [MAX_STRING_LENGTH]. */
internal fun appendBounded(sb: StringBuilder, c: Char) {
    if (sb.length >= MAX_STRING_LENGTH) throw SizeLimitExceeded()
    sb.append(c)
}

/** `a + b` under [MAX_STRING_LENGTH]. */
internal fun concatBounded(a: String, b: String): String {
    if (a.length.toLong() + b.length > MAX_STRING_LENGTH) throw SizeLimitExceeded()
    return a + b
}
