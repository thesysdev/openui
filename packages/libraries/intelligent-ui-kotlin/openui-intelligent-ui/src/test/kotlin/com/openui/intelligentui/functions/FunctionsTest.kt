package com.openui.intelligentui.functions

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIArray
import com.openui.compose.OpenUILibrary
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.intelligentui.IntelligentUI
import com.openui.intelligentui.screen
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** What the replay cannot show: the environment's clock, zone and draws, the spec, and a call drawn on screen. */
@RunWith(RobolectricTestRunner::class)
class FunctionsTest {
    // ---- The clock, the time zone and the draws ----

    @Test
    fun clockAndZoneDetermineNowAndToday() {
        // A moment before the epoch, a leap day, and New Year across midnight.
        for (zone in listOf("America/New_York", "Australia/Lord_Howe")) {
            for ((millis, now, west, east) in listOf(
                listOf(-125L, "1969-12-31T23:59:59.875Z", "1969-12-31", "1970-01-01"),
                listOf(951_782_400_000L, "2000-02-29T00:00:00.000Z", "2000-02-28", "2000-02-29"),
                listOf(1_798_761_600_000L, "2027-01-01T00:00:00.000Z", "2026-12-31", "2027-01-01"),
            )) {
                FunctionEnvironment.using(Replay.environment(millis as Long, zone)) {
                    assertEquals(OpenUIValue.of(now as String), Replay.value("@Now()"))
                    assertEquals(OpenUIValue.of((if (zone == "America/New_York") west else east) as String), Replay.value("@Today()"))
                }
            }
        }
    }

    @Test
    fun formatDateStyles() = FunctionEnvironment.using(Replay.environment(zone = "UTC")) {
        for ((style, expected) in listOf(
            "date" to "Oct 9, 2026", "short" to "Oct 9", "long" to "Friday, October 9, 2026", "weekday" to "Fri",
            "month" to "Oct 2026", "time" to "9:30 PM", "datetime" to "Oct 9 at 9:30 PM", "iso" to "2026-10-09",
        )) {
            val result = Replay.evaluate("root = Probe(@FormatDate(\"2026-10-09T21:30Z\", \"$style\"))")
            assertEquals(OpenUIValue.of(expected), result.value, style)
            assertEquals(emptyList(), result.errors, style)
        }
    }

    @Test
    fun aCalendarDateNeverShiftsWithTheZone() {
        for (zone in listOf("America/New_York", "Asia/Kolkata", "Australia/Lord_Howe")) {
            FunctionEnvironment.using(Replay.environment(zone = zone)) {
                assertEquals(OpenUIValue.of("Fri"), Replay.value("@FormatDate(\"2026-10-09\", \"weekday\")"), zone)
                assertEquals(OpenUIValue.of("2026-10-05"), Replay.value("@StartOf(\"2026-10-09\", \"week\")"), zone)
            }
        }
    }

    @Test
    fun drawsSelectBothEndsAndShuffleInDrawOrder() {
        val draws = RecordedDraws()
        val below1 = Math.nextDown(1.0)
        for ((call, sequence, expected) in listOf(
            Triple("@Random(1, 3, true)", listOf(0.0), "1"),
            Triple("@Random(3, 1, true)", listOf(below1), "3"),
            Triple("@Random(1, 5)", listOf(0.25), "2"),
            Triple("@Pick([])", emptyList(), "null"),
            Triple("@Pick([1, 2, 3])", listOf(0.0), "1"),
            Triple("@Pick([1, 2, 3])", listOf(below1), "3"),
            Triple("@Shuffle([1, 2, 3])", listOf(0.0, 0.75), "[3,2,1]"),
        )) {
            draws.reset(sequence)
            FunctionEnvironment.using(Replay.environment(random = draws::next)) {
                assertEquals(expected, Replay.value(call).toJson(), call)
            }
            assertTrue(draws.exhaustedExactly, call)
        }
    }

    @Test
    fun aDrawOutsideZeroToOneIsNullNotACrash() = FunctionEnvironment.using(Replay.environment(random = { 1.0 })) {
        val result = Replay.evaluate("root = Probe(@Pick([1, 2]))")
        assertEquals(OpenUIValue.NULL, result.value)
        assertTrue(result.errors.single().message.endsWith("@Pick threw: random draw must be in [0, 1)"), result.errors.toString())
    }

    @Test
    fun localTimesAtGapsAndOverlapsTakeTheEarlierOffset() {
        for ((zone, text, millis) in listOf(
            Triple("America/New_York", "2026-03-08T02:30", 1_772_955_000_000L),
            Triple("America/New_York", "2026-11-01T01:30", 1_793_511_000_000L),
            Triple("Australia/Lord_Howe", "2026-10-04T02:15", 1_791_042_300_000L),
            Triple("Australia/Lord_Howe", "2026-04-05T01:45", 1_775_313_900_000L),
        )) {
            assertEquals(millis, DateParser.milliseconds(text, ZoneId.of(zone)), "$text in $zone")
        }
    }

    /** JavaScriptCore's merge sort keeps the left item whenever the comparator gives NaN. */
    @Test
    fun sortWithNaNKeepsJavaScriptCoresOrder() {
        assertEquals(listOf(1.0, 2.0, 3.0, Double.NaN), jsSort(listOf(3.0, Double.NaN, 1.0, 2.0)) { a, b -> a - b })
        assertEquals(listOf(Double.NaN, 1.0, 3.0), jsSort(listOf(Double.NaN, 3.0, 1.0)) { a, b -> a - b })
        assertEquals(listOf(1.0, 2.0, 3.0, 4.0, 5.0), jsSort(listOf(5.0, 3.0, 4.0, 1.0, 2.0)) { a, b -> a - b })
    }

    // ---- What the model sees ----

    /** The functions in upstream's order, and the schema's `functions` (params and results) equal to upstream's. */
    @Test
    fun theSpecListsUpstreamsFunctionsInOrderWithTheirSchemas() {
        val expected = (OpenUIValue.fromJson(javaClass.getResource("/fixtures/expected-spec.json")!!.readText()) as OpenUIObject)
        val ours = OpenUIValue.fromJson(OpenUILibrary.IntelligentUI.specJson) as OpenUIObject
        assertEquals((expected["functions"] as OpenUIObject).keys, (ours["functions"] as OpenUIObject).keys)
        val theirSchemas = (expected["schema"] as OpenUIObject)["functions"] as OpenUIObject
        val ourSchemas = (ours["schema"] as OpenUIObject)["functions"] as OpenUIObject
        val differences = theirSchemas.keys.filter { Replay.canonical(theirSchemas[it]!!) != Replay.canonical(ourSchemas[it] ?: OpenUIValue.NULL) }
            .map { "$it\n  upstream: ${Replay.canonical(theirSchemas[it]!!)}\n  ours:     ${Replay.canonical(ourSchemas[it] ?: OpenUIValue.NULL)}" }
        assertEquals(emptyList(), differences, differences.joinToString("\n"))
    }

    // ---- Through the library, on screen ----

    @Test
    fun aCallDrawsThroughTheLibrary() = screen {
        show(
            """
            root = Col([Title(@Format(1234.5, "currency", null, "EUR")), Title(@Join(rows, " · ", "name")), Title(@Plural(@Range(0, 2)[1] + 1, "row"))])
            rows = [{name: "a"}, {name: "b"}]
            """.trimIndent(),
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue(texts().containsAll(listOf("€1,234.50", "a · b", "2 rows")), texts().toString())
    }

    @Test
    fun aBadArgumentIsANullCallWithAnError() {
        val result = Replay.evaluate("root = Probe(@Chunk([1, 2], 0))")
        assertEquals(OpenUIValue.NULL, result.value)
        assertEquals(listOf("Evaluating prop \"value\" on Probe failed: @Chunk threw: size must be 1 or more"), result.errors.map { it.message })
        assertEquals(OpenUIArray(listOf(OpenUIValue.of(1.0))), Replay.value("@Take([1, 2], 1)"))
    }
}
