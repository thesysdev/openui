// JavaScript's `new Date(string)` as Bun (JavaScriptCore) reads it: dates.ts first tests a strict
// calendar day, then Date takes ISO date-times and the legacy English date grammar. java.time's
// parsers accept other texts, so this follows JavaScriptCore's rules instead. A scanner keeps one
// token of lookahead, so even an arbitrarily long number, word or comment takes one pass.
package com.openui.intelligentui.functions

import com.openui.intelligentui.JsWhitespace
import java.time.ZoneId
import kotlin.math.abs

internal object DateParser {
    private const val LIMIT = DAY_LIMIT * MS_PER_DAY
    private val PLAIN_DATE = Regex("""(\d{4})-(\d{2})-(\d{2})""")

    /** ECMAScript TimeClip: whole milliseconds within 10^8 days of the epoch, else null. */
    fun clip(millis: Double): Long? = if (abs(millis) <= LIMIT) millis.toLong() else null

    /** dates.ts `DATE_ONLY` on the trimmed text: year, month and date as written. */
    fun plainDate(text: String): Triple<Long, Long, Long>? =
        PLAIN_DATE.matchEntire(text.jsTrim())?.destructured?.let { (y, m, d) -> Triple(y.toLong(), m.toLong(), d.toLong()) }

    /** `new Date(text).getTime()` with the viewer in [zone]; null for an Invalid Date. */
    fun milliseconds(text: String, zone: ZoneId): Long? {
        val parsed = instant(text) ?: return null
        val wall = parsed.millis
        val offset = parsed.offsetSeconds?.let { it * 1000 } ?: run {
            if (abs(wall) > LIMIT + MS_PER_DAY) return null
            // Bun looks up the offset of a wall time just outside TimeClip in an equivalent civil
            // year; only the offset comes from that year.
            val lookup = if (abs(wall) <= LIMIT) wall
            else (if (wall < 0) dayOf(2027, 4, 19) else dayOf(2008, 9, 13)) * MS_PER_DAY + Math.floorMod(wall, MS_PER_DAY)
            // At gaps and overlaps Date takes the offset before the transition: yesterday's offset,
            // unless the offset at the candidate instant is consistent. A gap has no consistent one.
            val before = offsetMillis(zone, lookup - MS_PER_DAY)
            val candidate = offsetMillis(zone, lookup - before)
            if (offsetMillis(zone, lookup - candidate) == candidate) candidate else before
        }
        return clip((wall - offset).toDouble())
    }

    /** A wall time in milliseconds and its offset from UTC in seconds (null: the viewer's zone). */
    private class Parsed(val millis: Long, val offsetSeconds: Long?)

    private fun instant(text: String): Parsed? {
        val input = DateScanner(text)
        val fields = DayFields()
        // The ISO prefix first. A non-ISO suffix falls back to the legacy grammar with the date
        // fields read so far; after T, a malformed time is invalid.
        if (input.peek == DateToken.Minus || input.peek == DateToken.Plus) {
            val sign = if (input.pop() == DateToken.Minus) -1 else 1
            // The legacy grammar ignores a leading sign; -000000 consumes the zero year first.
            val year = input.number(6)
            if (year == null || (year == 0L && sign < 0)) return legacy(input, fields)
            fields.parts.add(sign * year)
        } else {
            fields.parts.add(input.number(4) ?: return legacy(input, fields))
        }
        if (input.skip(DateToken.Minus)) {
            fields.parts.add(input.number(2, 1L..12L) ?: return legacy(input, fields))
            if (input.skip(DateToken.Minus)) fields.parts.add(input.number(2, 1L..31L) ?: return legacy(input, fields))
        }
        if (!input.skip(DateToken.Word("t"))) {
            return if (input.peek == DateToken.End) fields.instant(iso = true, time = 0, offset = 0) else legacy(input, fields)
        }
        val h = input.number(2, 0L..24L) ?: return null
        if (!input.skip(DateToken.Colon)) return null
        val sixty = if (h == 24L) 0L..0L else 0L..59L
        val m = input.number(2, sixty) ?: return null
        var sec = 0L
        var ms = 0L
        if (input.skip(DateToken.Colon)) {
            sec = input.number(2, sixty) ?: return null
            if (input.skip(DateToken.Dot)) {
                val n = input.pop() as? DateToken.Digits ?: return null
                if (h == 24L && n.value != 0L) return null
                ms = n.millis
            }
        }
        var offset: Long? = null
        if (input.skip(DateToken.Word("z"))) {
            offset = 0
        } else if (input.peek == DateToken.Plus || input.peek == DateToken.Minus) {
            val sign = if (input.pop() == DateToken.Minus) -1 else 1
            val hours: Long
            val minutes: Long
            val hhmm = input.number(4)
            if (hhmm != null) {
                hours = hhmm / 100
                minutes = hhmm % 100
            } else {
                hours = input.number(2) ?: return null
                if (!input.skip(DateToken.Colon)) return null
                minutes = input.number(2) ?: return null
            }
            if (hours >= 24 || minutes >= 60) return null
            offset = sign * (hours * 60 + minutes) * 60
        }
        if (input.peek != DateToken.End) return null
        return fields.instant(iso = true, time = ((h * 60 + m) * 60 + sec) * 1000 + ms, offset = offset)
    }

    /** Up to three numbers of a date, and a month named in words. */
    private class DayFields {
        val parts = ArrayList<Long>(3)
        var namedMonth: Long? = null

        fun instant(iso: Boolean, time: Long, offset: Long?): Parsed? {
            val first = parts.firstOrNull() ?: return null
            val second = parts.getOrNull(1)
            val third = parts.getOrNull(2)
            var year: Long
            val month: Long
            val date: Long
            val named = namedMonth
            when {
                named != null -> {
                    month = named
                    if (first in 1..31) {
                        date = first
                        year = second ?: 1
                    } else {
                        year = first
                        date = second ?: 1
                    }
                }
                iso || first !in 1..31 -> {
                    year = first
                    month = second ?: 1
                    date = third ?: 1
                }
                else -> {
                    month = first
                    date = second ?: 1
                    year = third ?: 1
                }
            }
            if (!iso && year in 0..99) year += if (year < 50) 2000 else 1900
            // Even the largest legacy offset (Int.MAX_VALUE seconds, under 69 years) cannot bring a
            // year outside this span back into TimeClip.
            if (year !in -272_000L..276_000L || month !in 1L..12L || date !in 1L..31L) return null
            return Parsed(dayOf(year, month, date) * MS_PER_DAY + time, offset)
        }
    }

    private val MONTHS = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
    private val ZONES = mapOf(
        "ut" to 0L, "utc" to 0L, "gmt" to 0L, "z" to 0L, "cdt" to -5L, "cst" to -6L, "edt" to -4L, "est" to -5L,
        "mdt" to -6L, "mst" to -7L, "pdt" to -7L, "pst" to -8L,
    )

    /** A legacy offset (`GMT+5`, `+0530`, `EST`), read as Bun reads it. */
    private class LegacyZone(var sign: Long = 1, var hours: Long? = null, var minutes: Long? = null) {
        val isUTC: Boolean get() = hours == 0L && minutes == 0L
        val needsMinute: Boolean get() = hours != null && minutes == null

        // Bun multiplies legacy offsets in unsigned 32-bit seconds, then checks the signed range
        // once it has read the whole string.
        val seconds: Long?
            get() {
                val h = hours ?: return null
                val value = (h * 3600 + (minutes ?: 0) * 60) and 0xFFFF_FFFFL
                return if (value <= Int.MAX_VALUE) sign * value else null
            }

        fun read(sign: Long, input: DateScanner): Boolean {
            this.sign = sign
            val number = input.peek as? DateToken.Digits
            if (number != null) input.pop()
            if (input.skip(DateToken.Colon)) {
                hours = number?.value ?: 0
                minutes = null
                return true
            }
            if (number == null || number.width > 4) return false
            hours = if (number.width <= 2) number.value else number.value / 100
            minutes = if (number.width <= 2) 0 else number.value % 100
            return true
        }
    }

    private fun legacy(input: DateScanner, fields: DayFields): Parsed? {
        val time = ArrayList<Long>(4) // hour, minute, second, millisecond
        var meridiem: Long? = null
        var zone = LegacyZone()
        var seenNumber = fields.parts.isNotEmpty()
        while (input.peek != DateToken.End) {
            when (val token = input.pop()) {
                is DateToken.Digits -> {
                    seenNumber = true
                    val n = token.value
                    val expectingTime = (time.size in 1..2 && n < 60) || (time.size == 3 && n < 1000)
                    if (input.skip(DateToken.Colon)) {
                        if (input.skip(DateToken.Colon)) {
                            if (time.isNotEmpty()) return null
                            time.addAll(listOf(n, 0))
                        } else {
                            if (time.size >= 4) return null
                            time.add(n)
                        }
                    } else if (input.skip(DateToken.Dot) && expectingTime) {
                        val fraction = input.pop() as? DateToken.Digits ?: return null
                        time.add(n)
                        if (time.size < 4) time.add(fraction.millis)
                        while (time.size < 4) time.add(0)
                    } else if (zone.needsMinute && n < 60) {
                        zone.minutes = n
                    } else if (expectingTime) {
                        time.add(n)
                        while (time.size < 4) time.add(0)
                        val next = input.peek
                        if (next != DateToken.End && next != DateToken.Space && next != DateToken.Plus && next != DateToken.Minus &&
                            next != DateToken.Word("z")
                        ) return null
                    } else {
                        if (fields.parts.size >= 3) return null
                        fields.parts.add(n)
                        input.skip(DateToken.Minus)
                    }
                }
                is DateToken.Word -> {
                    val month = MONTHS.indexOf(token.text.take(3))
                    val offset = ZONES[token.text]
                    if (month >= 0) {
                        fields.namedMonth = month + 1L
                        input.skip(DateToken.Minus)
                    } else if (time.isNotEmpty() && (token.text == "am" || token.text == "pm")) {
                        meridiem = if (token.text == "pm") 12 else 0
                    } else if (seenNumber && offset != null) {
                        zone = LegacyZone(if (offset < 0) -1 else 1, abs(offset), 0)
                    } else {
                        if (seenNumber || input.peek is DateToken.Digits) return null
                    }
                }
                DateToken.Minus, DateToken.Plus -> {
                    if (!zone.isUTC && time.isEmpty()) {
                        if (seenNumber) return null
                    } else if (!zone.read(if (token == DateToken.Minus) -1 else 1, input)) {
                        return null
                    }
                }
                DateToken.Close -> if (seenNumber) return null
                else -> Unit
            }
        }
        var hour = time.getOrElse(0) { 0 }
        val minute = time.getOrElse(1) { 0 }
        val second = time.getOrElse(2) { 0 }
        val ms = time.getOrElse(3) { 0 }
        meridiem?.let {
            if (hour > 12) return null
            hour = hour % 12 + it
        }
        if (hour > 24 || minute >= 60 || second >= 60 || ms >= 1000 || (hour == 24L && (minute != 0L || second != 0L || ms != 0L))) return null
        if (zone.hours != null && zone.seconds == null) return null
        return fields.instant(iso = false, time = ((hour * 60 + minute) * 60 + second) * 1000 + ms, offset = zone.seconds)
    }
}

/** One token of a date text. */
internal sealed interface DateToken {
    /** A run of digits: its [width], its first nine significant digits as [value], and as a fraction of a second in [millis]. */
    data class Digits(val width: Int, val value: Long, val millis: Long) : DateToken

    /** A run of letters, lower-cased, at most four kept (only month names may run longer). */
    data class Word(val text: String) : DateToken

    data object Plus : DateToken
    data object Minus : DateToken
    data object Dot : DateToken
    data object Colon : DateToken
    data object Close : DateToken
    data object Space : DateToken
    data object Other : DateToken
    data object End : DateToken
}

/** Tokens of a date text with one token of lookahead ([peek]). A NUL ends the text. */
internal class DateScanner(private val text: String) {
    private var at = 0
    var peek: DateToken = read()
        private set

    fun pop(): DateToken = peek.also { peek = read() }

    fun skip(token: DateToken): Boolean {
        if (peek != token) return false
        pop()
        return true
    }

    /** A number of exactly [width] digits within [range], consumed; else null. */
    fun number(width: Int, range: LongRange = 0L..999_999_999L): Long? {
        val n = peek as? DateToken.Digits ?: return null
        if (n.width != width || n.value !in range) return null
        pop()
        return n.value
    }

    private fun isSpace(c: Char) = JsWhitespace.isWhitespace(c) && c != '\u000B' && c != ' ' && c != ' '

    private fun read(): DateToken {
        if (at >= text.length || text[at] == '\u0000') return DateToken.End
        val first = text[at]
        if (first in '0'..'9') {
            var width = 0
            var value = 0L
            var significant = 0
            while (at < text.length && text[at] in '0'..'9') {
                if (significant < 9) value = value * 10 + (text[at] - '0')
                if (value > 0) significant++
                width++
                at++
            }
            var millis = value
            if (width < 3) millis *= if (width == 1) 100 else 10
            repeat(maxOf(0, minOf(width, 9) - 3)) { millis /= 10 }
            return DateToken.Digits(width, value, millis)
        }
        if (first.code >= 65 && !isSpace(first)) {
            // Three letters tell the keywords apart; month names alone may run on, so keep a fourth.
            val word = StringBuilder(4)
            while (at < text.length && text[at].code >= 65 && !isSpace(text[at])) {
                val c = text[at]
                if (word.length < 4) word.append(if (c.code <= 127) (c.code or 32).toChar() else '\u007F')
                at++
            }
            return DateToken.Word(word.toString())
        }
        at++
        return when (first) {
            '(' -> {
                // A comment, nested parentheses included.
                var depth = 1
                while (depth > 0 && at < text.length && text[at] != '\u0000') {
                    if (text[at] == '(') depth++
                    if (text[at] == ')') depth--
                    at++
                }
                DateToken.Other
            }
            ')' -> DateToken.Close
            '+' -> DateToken.Plus
            '-' -> DateToken.Minus
            '.' -> DateToken.Dot
            ':' -> DateToken.Colon
            else -> if (isSpace(first)) DateToken.Space else DateToken.Other
        }
    }
}
