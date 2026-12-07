// Calendar days and wall-clock times as JavaScript's Date computes them: the proleptic Gregorian
// calendar of java.time (no 1582 cutover, astronomical year zero), plus Date's own rules that
// java.time does not have: a Date is at most 10^8 days from the epoch, and Date.UTC reads a year
// from 0 through 99 as 1900 through 1999.
package com.openui.intelligentui.functions

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor

internal const val MS_PER_DAY: Long = 86_400_000L

/** TimeClip's bound in days: a valid Date is at most 10^8 days from 1970-01-01. */
internal const val DAY_LIMIT: Long = 100_000_000L

internal fun inDateRange(day: Long): Boolean = day in -DAY_LIMIT..DAY_LIMIT

/** Date.UTC's MakeDay: the day of [year], [month] (1-12; others roll into the next or previous years) and [date] (0 is the day before the 1st). */
internal fun dayOf(year: Long, month: Long, date: Long): Long =
    LocalDate.of((year + Math.floorDiv(month - 1, 12L)).toInt(), (Math.floorMod(month - 1, 12L) + 1).toInt(), 1).toEpochDay() + date - 1

/** The year Date.UTC reads for this date's year: 1900 through 1999 for 0 through 99. */
internal val LocalDate.utcYear: Long get() = if (year in 0..99) 1900L + year else year.toLong()

/** `toISOString().slice(0, 10)` of a date: four digits, or a sign and six outside 0 through 9999. */
internal val LocalDate.isoText: String
    get() {
        val y = if (year in 0..9999) year.toString().padStart(4, '0') else (if (year < 0) "-" else "+") + abs(year).toString().padStart(6, '0')
        return "$y-${monthValue.toString().padStart(2, '0')}-${dayOfMonth.toString().padStart(2, '0')}"
    }

/** dates.ts `isoDay`: a day as "YYYY-MM-DD" (`toISOString().slice(0, 10)`); "Invalid Date" outside Date's range. */
internal fun isoDay(day: Double): String {
    if (day != floor(day) || abs(day) > DAY_LIMIT) throw FunctionError("Invalid Date")
    return LocalDate.ofEpochDay(day.toLong()).isoText.take(10)
}

internal fun isoDay(day: Long): String = isoDay(day.toDouble())

/** The zone's offset at an instant, in milliseconds. */
internal fun offsetMillis(zone: ZoneId, epochMillis: Long): Long =
    zone.rules.getOffset(Instant.ofEpochMilli(epochMillis)).totalSeconds * 1000L

/** A time on the UTC or the viewer's civil timeline: [day] since 1970-01-01 and the time of day. */
internal class CivilTime(millis: Long) {
    val day: Long = Math.floorDiv(millis, MS_PER_DAY)
    val date: LocalDate = LocalDate.ofEpochDay(day)
    private val time = Math.floorMod(millis, MS_PER_DAY)
    private val hour = (time / 3_600_000).toInt()
    private val minute = (time / 60_000 % 60).toInt()
    private val second = (time / 1000 % 60).toInt()
    private val millisecond = (time % 1000).toInt()

    /** `toISOString()`. */
    val iso: String get() = "${date.isoText}T${two(hour)}:${two(minute)}:${two(second)}.${millisecond.toString().padStart(3, '0')}Z"

    /** `toLocaleString("en-US", STYLES[style])` as Bun's ICU writes it. */
    fun format(style: DateStyle): String {
        // The year of the era: 1 BC is year 0.
        val year = if (date.year > 0) date.year else 1 - date.year
        val month = date.month.getDisplayName(TextStyle.FULL, Locale.US)
        val weekday = date.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.US)
        val short = "${month.take(3)} ${date.dayOfMonth}"
        val clock = "${if (hour % 12 == 0) 12 else hour % 12}:${two(minute)}" + if (hour < 12) " AM" else " PM"
        return when (style) {
            DateStyle.date -> "$short, $year"
            DateStyle.short -> short
            DateStyle.long -> "$weekday, $month ${date.dayOfMonth}, $year"
            DateStyle.weekday -> weekday.take(3)
            DateStyle.month -> "${month.take(3)} $year"
            DateStyle.time -> clock
            DateStyle.datetime -> "$short at $clock"
            DateStyle.iso -> date.isoText
        }
    }

    private fun two(n: Int) = n.toString().padStart(2, '0')
}

/** `date` months later, kept within the month, as upstream's AddMonths computes it with Date.UTC. */
internal fun monthsLater(date: LocalDate, months: Double): String {
    // No two valid Dates are seven million months apart; checked before narrowing a huge count.
    if (abs(months) > 7_000_000) throw FunctionError("Invalid Date")
    val target = date.monthValue - 1 + months.toLong()
    val end = dayOf(date.utcYear, target + 2, 0)
    if (!inDateRange(end)) throw FunctionError("Invalid Date")
    val last = LocalDate.ofEpochDay(end).dayOfMonth
    return isoDay(dayOf(date.utcYear, target + 1, minOf(date.dayOfMonth, last).toLong()))
}

/** Whole months from [from] to [to], as upstream's MonthsBetween counts them. */
internal fun wholeMonths(from: LocalDate, to: LocalDate): Long {
    val count = (to.year - from.year) * 12L + (to.monthValue - from.monthValue)
    return when {
        count > 0 && to.dayOfMonth < from.dayOfMonth -> count - 1
        count < 0 && to.dayOfMonth > from.dayOfMonth -> count + 1
        else -> count
    }
}

/**
 * dates.ts `parseDate`: the calendar day (null where Date.UTC gives NaN for it) and the civil time
 * the date is read at (UTC for a calendar date, the zone's wall time for an instant).
 */
internal class ParsedDate(val day: Long?, val local: CivilTime) {
    fun validDay(): Long = day ?: throw FunctionError("Invalid Date")

    fun isoDay(): String = isoDay(validDay())
}

/**
 * A "YYYY-MM-DD" is a calendar date with no time zone; a timestamp or an ISO date-time is read in
 * [zone]. Anything else Date cannot read throws upstream's `invalid date "<value>"`.
 */
internal fun parseDate(value: TextOrNumber, zone: ZoneId): ParsedDate {
    val stamp = when (value) {
        is TextOrNumber.Text -> {
            DateParser.plainDate(value.v)?.let { (y, m, d) ->
                val day = dayOf(if (y < 100) 1900 + y else y, m, d)
                val local = CivilTime(day * MS_PER_DAY)
                if (local.date.monthValue.toLong() != m || local.date.dayOfMonth.toLong() != d) throw FunctionError("invalid date \"${value.v}\"")
                return ParsedDate(day, local)
            }
            DateParser.milliseconds(value.v, zone) ?: throw FunctionError("invalid date \"${value.v}\"")
        }
        is TextOrNumber.Num -> DateParser.clip(value.v) ?: throw FunctionError("invalid date \"${jsText(value.v)}\"")
    }
    val local = CivilTime(stamp + offsetMillis(zone, stamp))
    val day = dayOf(local.date.utcYear, local.date.monthValue.toLong(), local.date.dayOfMonth.toLong())
    return ParsedDate(day.takeIf(::inDateRange), local)
}
