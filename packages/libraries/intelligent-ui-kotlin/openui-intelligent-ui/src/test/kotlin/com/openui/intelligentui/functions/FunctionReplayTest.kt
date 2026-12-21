// Upstream's own function results, replayed through this runtime with the library's functions.
// fixtures/intelligent-ui-functions.json is openui-rs's conformance/golden/intelligent-ui-functions.json:
// its reference ran upstream's src/lib/functions (library 0.0.2) in Bun through lang-core's parser and
// evaluator, each call the prop of a `Probe` component, in four time zones with the clock fixed and
// Math.random recorded. Each case holds the program, the probe's value, the evaluation errors and the
// parse errors. Values JSON cannot carry are tagged: {"$num": "-0" | "NaN" | "Infinity" | "-Infinity"},
// {"$utf16": [units]} for a string with a lone surrogate.
package com.openui.intelligentui.functions

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class FunctionReplayTest {
    private class Case(json: OpenUIObject) {
        val function: String = json["function"]?.stringOrNull().orEmpty()
        val args: List<OpenUIValue> = (json["args"] as? OpenUIArray)?.items.orEmpty()
        val source: String = json["source"]?.stringOrNull().orEmpty()
        val value: OpenUIValue = json["value"] ?: OpenUIValue.NULL
        val errors: OpenUIValue = json["errors"] ?: OpenUIArray(emptyList())
        val parseErrors: OpenUIValue = json["parseErrors"] ?: OpenUIArray(emptyList())
        val zone: String? = json["zone"]?.stringOrNull()
        val draws: List<Double>? = (json["draws"] as? OpenUIArray)?.items?.mapNotNull { it.numberOrNull() }
    }

    /** The recorded [errors] with each `@Name threw: <message>` cut to the message's first line, trimmed, as the runtime reports it. */
    private fun firstLineOfThrows(errors: OpenUIValue): OpenUIValue = OpenUIArray((errors as? OpenUIArray)?.items.orEmpty().map { error ->
        val message = (error as? OpenUIObject)?.get("message")?.stringOrNull() ?: return@map error
        val at = message.indexOf(" threw: ").takeIf { it >= 0 } ?: return@map error
        val reason = message.substring(at + 8).lineSequence().map { it.trim() }.firstOrNull { it.isNotEmpty() } ?: return@map error
        OpenUIObject(error.keys.map { it to if (it == "message") OpenUIValue.of(message.substring(0, at + 8) + reason) else (error[it] ?: OpenUIValue.NULL) })
    })

    /**
     * Why a recorded case can differ here. Each is a boundary of the runtime's typed functions (or of
     * its parser), not of a function body; the test pins how many evaluations each explains. A throw
     * is reported as lang-core reports it, `@Name threw: <message>`, with the message's first line.
     */
    private enum class Gap(val reason: String) {
        /**
         * A `number` param (or the number case of a union) takes finite numbers only: Infinity or NaN
         * makes the call null with `@Name threw: argument "x" fits none of its types`. Upstream computes
         * with it (`@Pow(Infinity, 0)` is 1), or its body throws its own message.
         */
        NonFiniteNumber("non-finite number"),

        /**
         * The runtime reports the first line of a thrown message, trimmed (a decoder's message goes on
         * with the input it read); upstream reports the message whole, so `not a hex color: ` keeps its
         * trailing space there.
         */
        ThrowMessageLine("throw message line"),

        /** A `number[]` param leaves out null and non-finite items, so @Allocate never sees the weight it would reject. */
        NumberListItem("number list item"),

        /**
         * A `string | number` or `any[] | string` param reads only those cases: another value makes the
         * call null with `fits none of its types`. Upstream passes a boolean, a list or an object through
         * (`new Date(true)`, `String([1])`), or its body throws on it (`list.some is not a function`).
         */
        OutsideUnion("value outside the union"),

        /**
         * A choice param given a list or an object: the call is null with `fits none of its types`.
         * Upstream uses it as a key (`STYLES[["short"]]` reads "short"; another formats with no options).
         */
        OutsideChoice("value outside the choice"),

        /**
         * `Math.pow` with an exponent outside 0 through 1000 is the C library's `pow`, which differs by
         * platform: the recording's (macOS) rounds `pow(1.0001, -9)` an ulp above the exact result,
         * which @Payment's `1 - pow` magnifies. Here an integral power is rounded exactly, as macOS does
         * for `pow(1.23456789, 1001)`, where the JVM's `Math.pow` is an ulp off.
         */
        PlatformPow("C library pow"),

        /** The runtime's parser writes an `excess-args` error without lang-core's `path: ""`. */
        ExcessArgsPath("excess-args path"),
    }

    private val recording = OpenUIValue.fromJson(javaClass.getResource("/fixtures/intelligent-ui-functions.json")!!.readText()) as OpenUIObject
    private val fitsNone = Regex("""@\w+ threw: argument "(\w+)" fits none of its types""")

    @Test
    fun everyRecordedCallReplays() {
        val cases = (recording["cases"] as OpenUIArray).items.map { Case(it as OpenUIObject) }
        val header = recording["header"] as OpenUIObject
        val clock = header["clock"]!!.numberOrNull()!!.toLong()
        val zones = (header["zones"] as OpenUIArray).items.map { it.stringOrNull()!! }
        assertEquals(3125, cases.size)
        assertEquals(listOf("UTC", "America/New_York", "Asia/Kolkata", "Australia/Lord_Howe"), zones)
        // Every function has recorded calls.
        assertEquals(intelligentUIFunctions.map { it.name }.toSet(), cases.map { it.function }.toSet())

        val draws = RecordedDraws()
        var evaluations = 0
        var equal = 0
        val gaps = HashMap<Gap, Int>()
        val unexplained = ArrayList<String>()
        for (case in cases) {
            // A case without a zone gave the same result in all four.
            for (zone in case.zone?.let(::listOf) ?: zones) {
                evaluations++
                draws.reset(case.draws.orEmpty())
                val result = FunctionEnvironment.using(Replay.environment(clock, zone, draws::next)) { Replay.evaluate(case.source) }
                assertTrue(draws.exhaustedExactly, "${case.source} in $zone: wrong number of draws")
                val value = Replay.canonical(Replay.tagged(result.value))
                val errors = Replay.canonical(OpenUIArray(result.errors.map { Replay.recorded(it, parse = false) }))
                val parseErrors = Replay.canonical(OpenUIArray(result.parseErrors.map { Replay.recorded(it, parse = true) }))
                val sameValue = value == Replay.canonical(case.value)
                val sameErrors = errors == Replay.canonical(case.errors)
                if (sameValue && sameErrors && parseErrors == Replay.canonical(case.parseErrors)) {
                    equal++
                    continue
                }
                val gap = gap(case, result) ?: Gap.ExcessArgsPath.takeIf {
                    sameValue && sameErrors && parseErrors == Replay.canonical(case.parseErrors).replace(""""path":"",""", "")
                } ?: Gap.ThrowMessageLine.takeIf {
                    sameValue && parseErrors == Replay.canonical(case.parseErrors) && errors == Replay.canonical(firstLineOfThrows(case.errors))
                }
                if (gap != null) {
                    gaps.merge(gap, 1, Int::plus)
                } else {
                    unexplained += "${case.source} in $zone:\n  value $value, expected ${Replay.canonical(case.value)}" +
                        "\n  errors $errors, expected ${Replay.canonical(case.errors)}\n  parse errors $parseErrors, expected ${Replay.canonical(case.parseErrors)}"
                }
            }
        }
        println("Function replay: $evaluations evaluations, $equal equal upstream's; differences: " + Gap.entries.joinToString { "${it.reason} ${gaps[it] ?: 0}" })
        assertEquals(emptyList(), unexplained, unexplained.joinToString("\n"))
        assertEquals(
            mapOf(
                Gap.NonFiniteNumber to 224, Gap.NumberListItem to 8, Gap.OutsideUnion to 416, Gap.OutsideChoice to 20,
                Gap.PlatformPow to 4, Gap.ExcessArgsPath to 4, Gap.ThrowMessageLine to 12,
            ),
            gaps,
        )
        assertEquals(9704, evaluations)
        assertEquals(9016, equal)
    }

    /** The gap that explains a difference, from the arguments and the runtime's report; null when none does. */
    private fun gap(case: Case, result: ReplayResult): Gap? {
        val params = PARAMS.getValue(case.function)
        val ours = result.value.numberOrNull()
        val theirs = case.value.numberOrNull()
        if (case.function in setOf("Pow", "Payment") && ours != null && theirs != null && kotlin.math.abs(ours - theirs) <= 1e-12 * kotlin.math.abs(theirs)) {
            return Gap.PlatformPow
        }
        // A number list given a null or non-finite item.
        val list = NUMBER_LISTS[case.function]?.let { (case.args.getOrNull(params.indexOf(it)) as? OpenUIArray)?.items }
        if (list?.any { it.isNull || isNonFinite(it) } == true) return Gap.NumberListItem
        // An argument the generated reader cannot read: the call is null and the runtime says which.
        val param = result.errors.lastOrNull()?.message?.let { fitsNone.find(it) }?.groupValues?.get(1) ?: return null
        if (!result.value.isNull) return null
        val argument = case.args.getOrNull(params.indexOf(param)) ?: return null
        return when {
            isNonFinite(argument) -> Gap.NonFiniteNumber
            param in CHOICES -> Gap.OutsideChoice
            (case.function to param) in UNIONS -> Gap.OutsideUnion
            else -> null
        }
    }

    private companion object {
        /** Each function's params, in order (upstream's signatures). */
        val PARAMS: Map<String, List<String>> by lazy {
            val spec = OpenUIValue.fromJson(FunctionReplayTest::class.java.getResource("/fixtures/expected-spec.json")!!.readText()) as OpenUIObject
            val functions = (spec["schema"] as OpenUIObject)["functions"] as OpenUIObject
            functions.keys.associateWith { name -> (((functions[name] as OpenUIObject)["params"] as OpenUIObject)["properties"] as OpenUIObject).keys.toList() }
        }

        /** The `number[]` params. */
        val NUMBER_LISTS = mapOf("Allocate" to "weights", "Histogram" to "values", "Stats" to "values")

        /** The choice params, by name. */
        val CHOICES = setOf("kind", "style", "agg", "direction", "unit")

        /** The `string | number` and `any[] | string` params. */
        val UNIONS = setOf("Includes" to "list", "Slice" to "list", "Pad" to "value") +
            listOf("FormatDate", "AddDays", "AddMonths", "StartOf").map { it to "date" } +
            listOf("DaysBetween", "MonthsBetween").flatMap { listOf(it to "from", it to "to") }
    }

    /** A recorded Infinity, -Infinity or NaN (`{"$num": ...}` other than -0). */
    private fun isNonFinite(value: OpenUIValue): Boolean = (value as? OpenUIObject)?.get("\$num")?.stringOrNull().let { it != null && it != "-0" }
}
