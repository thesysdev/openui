// Dates: the clock, formatting and calendar arithmetic. Upstream's lib/functions/dates.ts, in its
// order. A "YYYY-MM-DD" is a calendar day with no time zone; a timestamp or an ISO date-time is read
// in the function environment's time zone.
package com.openui.intelligentui.functions

import com.openui.annotations.OpenUIFunction
import java.time.LocalDate
import kotlin.math.truncate

// FormatDate's styles.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class DateStyle { date, short, long, weekday, month, time, datetime, iso }

// StartOf's units.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class StartUnit { week, month, year }

/** The current date and time as an ISO string */
@OpenUIFunction
internal fun now(): String {
    val millis = DateParser.clip(FunctionEnvironment.current().clock.millis().toDouble()) ?: throw FunctionError("Invalid Date")
    return CivilTime(millis).iso
}

/** Today's date in the viewer's time zone, as "YYYY-MM-DD" */
@OpenUIFunction
internal fun today(): String {
    val clock = FunctionEnvironment.current().clock
    return parseDate(TextOrNumber.Num(clock.millis().toDouble()), clock.zone).isoDay()
}

/** A date as text: "date" Oct 9, 2026 (default), "short" Oct 9, "long" Friday, October 9, 2026, "weekday" Fri, "month" Oct 2026, "time" 9:30 PM, "datetime", "iso" 2026-10-09. Dates are "YYYY-MM-DD", ISO or a timestamp; "time" and "datetime" need a timestamp or an ISO date-time, as a plain date has no time */
@OpenUIFunction
internal fun formatDate(date: TextOrNumber, style: DateStyle? = null): String {
    val parsed = parseDate(date, viewerZone())
    // A calendar date formats in UTC, so its day never shifts with the viewer's zone.
    return if (style == DateStyle.iso) parsed.isoDay() else parsed.local.format(style ?: DateStyle.date)
}

/** The date days later (negative: earlier), as "YYYY-MM-DD" */
@OpenUIFunction
internal fun addDays(date: TextOrNumber, days: Double): String =
    isoDay(parseDate(date, viewerZone()).validDay() + truncate(days))

/** The date months later (negative: earlier), kept within the month (Jan 31 + 1 is Feb 28), as "YYYY-MM-DD"; 12 months is a year */
@OpenUIFunction
internal fun addMonths(date: TextOrNumber, months: Double): String =
    monthsLater(LocalDate.ofEpochDay(parseDate(date, viewerZone()).validDay()), truncate(months))

/** Calendar days from one date to another (negative if to is earlier) */
@OpenUIFunction
internal fun daysBetween(from: TextOrNumber, to: TextOrNumber): Double {
    val zone = viewerZone()
    // Upstream parses `to` first, so its error is the one reported.
    val last = parseDate(to, zone).day
    val first = parseDate(from, zone).day
    // A day outside Date.UTC's range is NaN, as upstream's; the result's check then rejects it.
    return if (last == null || first == null) Double.NaN else (last - first).toDouble()
}

/** Whole months from one date to another (negative if to is earlier); @Floor(@MonthsBetween(birthday, @Today()) / 12) is an age */
@OpenUIFunction
internal fun monthsBetween(from: TextOrNumber, to: TextOrNumber): Double {
    val zone = viewerZone()
    val first = parseDate(from, zone).day
    val last = parseDate(to, zone).day
    if (first == null || last == null) return Double.NaN
    return wholeMonths(LocalDate.ofEpochDay(first), LocalDate.ofEpochDay(last)).toDouble()
}

/** First day of the date's "week" (Monday), "month" or "year", as "YYYY-MM-DD" */
@OpenUIFunction
internal fun startOf(date: TextOrNumber, unit: StartUnit): String {
    val day = parseDate(date, viewerZone()).validDay()
    val civil = LocalDate.ofEpochDay(day)
    return when (unit) {
        StartUnit.week -> isoDay(mondayOf(day))
        StartUnit.month -> isoDay(dayOf(civil.utcYear, civil.monthValue.toLong(), 1))
        StartUnit.year -> isoDay(dayOf(civil.utcYear, 1, 1))
    }
}

// ---- Shared by the date and data functions ----

private fun viewerZone() = FunctionEnvironment.current().clock.zone

/** The Monday on or before [day] (1970-01-01 was a Thursday). */
internal fun mondayOf(day: Long): Long = day - Math.floorMod(day + 3, 7L)
