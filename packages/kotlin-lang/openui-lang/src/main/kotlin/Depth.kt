package com.openui.lang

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
@OpenUIInternalApi
public const val NESTING_LIMIT: Int = 128

/**
 * The longest string the library produces, in UTF-16 code units (concatenation, `String(x)`, JSON,
 * cache keys, serialization). Past it the producer reports `size-limit`.
 */
@OpenUIInternalApi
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
internal open class SizeLimitExceeded(message: String = SIZE_LIMIT_MESSAGE) : RuntimeException(message) {
    // No stack trace (control flow); the 4-argument constructor needs API 24.
    override fun fillInStackTrace(): Throwable = this
}

/**
 * The work one evaluating call may do (native; lang-core has no budget and freezes instead). One step
 * is one node visit (memo hits included), one `@Each` substitution visit, one prop value visited, or
 * one array item a built-in or a member read walks. Nested `@Each` or shared sub-trees can multiply
 * work far past the node cap before it applies; past this budget evaluation stops.
 */
internal const val MAX_EVALUATION_STEPS: Long = 1_000_000

/**
 * The UTF-16 units of all strings one evaluating call builds (concatenation, `@ToAssistant` and
 * `@OpenUrl` text), counted when each is built. [MAX_STRING_LENGTH] bounds one string; this bounds
 * their total (doubling chains, the same long string built for many props).
 */
internal const val MAX_EVALUATION_STRING_UNITS: Long = 1L shl 22

internal const val WORK_LIMIT_MESSAGE: String =
    "Evaluation exceeds the supported work ($MAX_EVALUATION_STEPS steps); the rest is null"

internal const val STRING_BUDGET_MESSAGE: String =
    "Strings built during evaluation exceed the supported total ($MAX_EVALUATION_STRING_UNITS UTF-16 units); the rest is null"

/**
 * An evaluating call passed [MAX_EVALUATION_STEPS] or [MAX_EVALUATION_STRING_UNITS]: caught where
 * [SizeLimitExceeded] is (code `size-limit`), reported once per call; every later step throws again,
 * so the rest of the call ends at once and what was built before stays.
 */
internal class EvaluationBudgetExceeded(message: String) : SizeLimitExceeded(message)

/**
 * One budget of [MAX_EVALUATION_STEPS] steps and [MAX_EVALUATION_STRING_UNITS] string units. A render
 * pass has two: one for the root, and one that every other evaluation on that parse result (queries,
 * mutations, presses, bindings) shares until the next root evaluation (see [ParseResult]).
 */
internal class EvaluationBudget {
    @Volatile private var steps = 0L
    @Volatile private var stringUnits = 0L
    /** The budget error was reported: one report per budget. */
    @Volatile private var reported = false

    /** Charges [n] steps; past the budget throws [EvaluationBudgetExceeded] (and again on every later charge). */
    fun work(n: Int) {
        steps += n
        if (steps > MAX_EVALUATION_STEPS) throw EvaluationBudgetExceeded(WORK_LIMIT_MESSAGE)
    }

    /** Charges a built string; past the budget throws [EvaluationBudgetExceeded]. */
    fun built(str: String): String {
        stringUnits += str.length
        if (stringUnits > MAX_EVALUATION_STRING_UNITS) throw EvaluationBudgetExceeded(STRING_BUDGET_MESSAGE)
        return str
    }

    /** Whether a caught size limit is reported: always, except a budget error after the first. */
    fun reports(e: SizeLimitExceeded): Boolean {
        if (e !is EvaluationBudgetExceeded) return true
        if (reported) return false
        reported = true
        return true
    }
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
