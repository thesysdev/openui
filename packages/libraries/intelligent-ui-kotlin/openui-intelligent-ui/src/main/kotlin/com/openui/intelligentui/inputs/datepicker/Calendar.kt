package com.openui.intelligentui

import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

private val datePattern = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
private val shortDate = DateTimeFormatter.ofPattern("MMM d, uuuu", Locale.US)
private val longDate = DateTimeFormatter.ofPattern("EEEE, MMMM d, uuuu", Locale.US)
private val monthName = DateTimeFormatter.ofPattern("MMMM uuuu", Locale.US)

internal fun parseCivilDate(value: String?): LocalDate? =
    value?.takeIf(datePattern::matches)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

internal fun LocalDate.calendarLabel(): String = format(shortDate)
internal fun LocalDate.calendarDescription(): String = format(longDate)
internal fun YearMonth.calendarLabel(): String = format(monthName)

internal fun calendarWeeks(month: YearMonth): List<List<LocalDate?>> {
    val leading = month.atDay(1).dayOfWeek.value % 7
    val cells = ((leading + month.lengthOfMonth() + 6) / 7) * 7
    return List(cells) { index ->
        val day = index - leading + 1
        if (day in 1..month.lengthOfMonth()) month.atDay(day) else null
    }.chunked(7)
}

internal class CalendarBounds(min: String?, max: String?) {
    private val first = parseCivilDate(min) ?: LocalDate.of(0, 1, 1)
    private val last = parseCivilDate(max) ?: LocalDate.of(9999, 12, 31)

    fun allows(day: LocalDate): Boolean = day in first..last

    fun initialMonth(day: LocalDate): YearMonth =
        YearMonth.from(if (first <= last) day.coerceIn(first, last) else first)

    fun allows(month: YearMonth): Boolean =
        first <= last && month.atEndOfMonth() >= first && month.atDay(1) <= last
}
