// Data: shaping Query rows for tables and charts. Upstream's lib/functions/data.ts, in its order.
package com.openui.intelligentui.functions

import com.openui.annotations.OpenUIFunction
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.truncate

// The aggregations.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class Agg { sum, avg, count, min, max }

// Top's directions.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class Direction { desc, asc }

// Bucket's periods.
@Suppress("EnumEntryName", "ktlint:standard:enum-entry-name-case")
internal enum class BucketUnit { day, week, month }

// `{key: string | number, value: number}`: a GroupBy or Bucket row.
internal data class KeyValue(val key: TextOrNumber, val value: Double)

// `{key: string, value: number}`: a Histogram bin.
internal data class Bin(val key: String, val value: Double)

// Stats' summary.
internal data class Summary(val count: Double, val min: Double, val max: Double, val mean: Double, val median: Double, val stdev: Double)

/** One row per distinct key, in first-seen order; value is agg of field (default "sum"), or the row count without a field */
@OpenUIFunction
internal fun groupBy(rows: List<OpenUIValue>, key: String, field: String? = null, agg: Agg? = null): List<KeyValue> {
    val aggregate = Aggregate(field, agg)
    return groups(rows, FieldReader(key, methods = true)).map { (k, members) -> KeyValue(k.value, aggregate(members)) }
}

/** One row per rowKey value, under key, with a column per colKey value holding agg of field, for stacked or grouped charts */
@OpenUIFunction
internal fun pivot(rows: List<OpenUIValue>, rowKey: String, colKey: String, field: String? = null, agg: Agg? = null): List<Map<String, TextOrNumber>> {
    val column = FieldReader(colKey, methods = true)
    val aggregate = Aggregate(field, agg)
    // Object assignment writes keys as text: a number and its text share a column, and `__proto__`
    // sets the prototype, which takes no own key. The writer orders the keys as JavaScript does.
    val columns = groups(rows, column).keys.map { it.spelling }.filter { it != "__proto__" }
    return groups(rows, FieldReader(rowKey, methods = true)).map { (k, members) ->
        val out = LinkedHashMap<String, TextOrNumber>()
        out["key"] = k.value
        for (name in columns) out[name] = TextOrNumber.Num(0.0)
        for ((c, cell) in groups(members, column)) if (c.spelling != "__proto__") out[c.spelling] = TextOrNumber.Num(aggregate(cell))
        out
    }
}

/** The n rows with the largest field ("asc": the smallest) */
@OpenUIFunction
internal fun top(rows: List<OpenUIValue>, field: String, n: Double, direction: Direction? = null): List<OpenUIValue> {
    val reader = FieldReader(field)
    val sign = if (direction == Direction.asc) 1.0 else -1.0
    // Rows without a number go last; ties keep the input order. The values are finite, so the order
    // is a total one and any stable sort gives upstream's.
    val ranked = rows.mapIndexed { i, row -> Ranked(row, i, toNum(reader.read(row))) }.sortedWith { a, b ->
        when {
            a.value == null || b.value == null -> if (a.value == b.value) a.index - b.index else if (a.value == null) 1 else -1
            else -> ((a.value - b.value) * sign).takeIf { it != 0.0 }?.let { if (it < 0) -1 else 1 } ?: (a.index - b.index)
        }
    }
    return ranked.take(clampedCount(maxOf(0.0, n), rows.size)).map { it.row }
}

/** Rows whose field is from min to max, both included; compares numbers, dates by day ("YYYY-MM-DD", ISO or a timestamp), or text. Leave min or max null for an open end */
@OpenUIFunction
internal fun between(rows: List<OpenUIValue>, field: String, min: OpenUIValue? = null, max: OpenUIValue? = null): List<OpenUIValue> {
    val reader = FieldReader(field)
    val zone = FunctionEnvironment.current().clock.zone
    return rows.filter { row ->
        val v = reader.read(row)?.takeUnless { it.isNull } ?: return@filter false
        (min == null || compare(v, min, zone) >= 0) && (max == null || compare(v, max, zone) <= 0)
    }
}

/** Rows per day, week (from Monday) or month of dateField, in date order, empty periods 0 for sum and count; key is "YYYY-MM-DD", or "YYYY-MM" for months */
@OpenUIFunction
internal fun bucket(rows: List<OpenUIValue>, dateField: String, unit: BucketUnit, field: String? = null, agg: Agg? = null): List<KeyValue> {
    val reader = FieldReader(dateField)
    val zone = FunctionEnvironment.current().clock.zone
    // A valid instant can have a local midnight outside Date.UTC's range: its period is NaN (null
    // here), kept apart from a date that failed to parse (skipped).
    val byPeriod = LinkedHashMap<Long?, MutableList<OpenUIValue>>()
    for (row in rows) {
        val day = reader.read(row)?.let { dataDay(it, zone) } ?: continue
        val start = if (day.isNaN()) null else periodStart(day.toLong(), unit).takeUnless { unit == BucketUnit.month && !inDateRange(it) }
        byPeriod.getOrPut(start) { ArrayList() }.add(row)
    }
    val aggregate = Aggregate(field, agg)
    val sorted = jsSort(byPeriod.keys.map { it?.toDouble() ?: Double.NaN }) { a, b -> a - b }
    // A NaN at either end stops upstream's walk before it starts.
    val first = sorted.firstOrNull()?.takeUnless { it.isNaN() }?.toLong() ?: return emptyList()
    val last = sorted.last().takeUnless { it.isNaN() }?.toLong() ?: return emptyList()
    val out = ArrayList<KeyValue>()
    fun add(start: Long) {
        if (out.size >= MAX_ITEMS) tooMany("periods")
        val label = isoDay(start)
        out.add(KeyValue(TextOrNumber.Text(if (unit == BucketUnit.month) label.take(7) else label), byPeriod[start]?.let(aggregate::invoke) ?: 0.0))
    }
    if (aggregate.mode == Agg.sum || aggregate.mode == Agg.count) {
        // Every period from the first to the last, empty ones 0.
        var start = first
        while (start <= last) {
            add(start)
            start = nextPeriod(start, unit)
        }
    } else {
        // Only the periods with rows: the ones upstream's walk from the first period reaches.
        val skipped = skippedByWalk(first, last, unit)
        byPeriod.keys.filterNotNull().filter { it in first..last && it !in skipped }.sorted().forEach(::add)
    }
    return out
}

/** Copy of the rows with field replaced by its running total (field "" for a list of numbers) */
@OpenUIFunction
internal fun cumulative(rows: List<OpenUIValue>, field: String): List<OpenUIValue> {
    val reader = FieldReader(field)
    var total = 0.0
    return mapField(rows, field, rows.map { row -> (total + (toNum(reader.read(row)) ?: 0.0)).also { total = it } })
}

/** Copy of the rows with field replaced by the average of its last window values (field "" for a list of numbers) */
@OpenUIFunction
internal fun movingAvg(rows: List<OpenUIValue>, field: String, window: Double): List<OpenUIValue> {
    val w = truncate(window)
    if (w < 1) throw FunctionError("window must be at least 1")
    val reader = FieldReader(field)
    val values = rows.map { toNum(reader.read(it)) ?: 0.0 }
    val width = clampedCount(w, values.size)
    // Each average sums its span left to right, as upstream's reduce.
    val averages = values.indices.map { i ->
        val from = maxOf(0, i - width + 1)
        var sum = 0.0
        for (j in from..i) sum += values[j]
        sum / (i - from + 1)
    }
    return mapField(rows, field, averages)
}

/** Percent change from previous to current, e.g. @Change(120, 100) is 20; null when previous is 0 */
@OpenUIFunction
internal fun change(current: Double, previous: Double): Double? =
    // No previous value is normal while data loads, so it is null without an error.
    if (previous == 0.0) null else finite((current - previous) / abs(previous) * 100)

/** Counts numbers into equal-width bins as {key, value} rows: key is the bin's start, value the count; min and max fix the range, default the data's */
@OpenUIFunction
internal fun histogram(values: List<Double>, bins: Double, min: Double? = null, max: Double? = null): List<Bin> {
    val n = truncate(bins)
    if (n < 1 || n > 500) throw FunctionError("bins must be from 1 to 500")
    val lo = min ?: values.reduceOrNull(::minOf) ?: 0.0
    val top = max ?: values.reduceOrNull(::maxOf) ?: 1.0
    val hi = if (top <= lo) lo + 1 else top
    val width = (hi - lo) / n
    val decimals = maxOf(0.0, 1 - floor(log10(width)))
    if (decimals > 100) throw FunctionError("toFixed() argument must be between 0 and 100")
    val counts = IntArray(n.toInt())
    for (v in values) {
        if (v < lo || v > hi) continue
        val index = floor((v - lo) / width)
        if (!index.isNaN()) counts[minOf(n - 1, index).toInt()]++
    }
    return counts.mapIndexed { i, count -> Bin(jsText(fixed(lo + i * width, decimals.toInt())), count.toDouble()) }
}

/** Summary of numbers, all zeros for an empty list */
@OpenUIFunction
internal fun stats(values: List<Double>): Summary {
    if (values.isEmpty()) return Summary(0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    val count = values.size
    // Sorted as upstream's `(a, b) => a - b`, which keeps -0 and 0 in input order.
    val sorted = jsSort(values) { a, b -> a - b }
    val mean = values.sum() / count
    val mid = count / 2
    val median = if (count % 2 == 1) sorted[mid] else (sorted[mid - 1] + sorted[mid]) / 2
    val stdev = kotlin.math.sqrt(values.fold(0.0) { acc, v -> acc + (v - mean) * (v - mean) } / count)
    return Summary(count.toDouble(), sorted.first(), sorted.last(), mean, median, stdev)
}

// ---- Shared by the data functions ----

private class Ranked(val row: OpenUIValue, val index: Int, val value: Double?)

/**
 * A `Map` key of helpers.ts `groups`: a number (SameValueZero: -0 is 0, NaN is NaN), or the text of
 * anything else ("Unknown" for null, undefined and "").
 */
private sealed interface GroupKey {
    val value: TextOrNumber

    /** `String(key)`, the column name the key writes. */
    val spelling: String

    data class Num(val n: Double) : GroupKey {
        override val value get() = TextOrNumber.Num(n)
        override val spelling get() = jsText(n)
    }

    data class Text(val text: String) : GroupKey {
        override val value get() = TextOrNumber.Text(text)
        override val spelling get() = text
    }

    companion object {
        fun of(raw: OpenUIValue?): GroupKey {
            raw?.numberOrNull()?.let { return Num(if (it == 0.0) 0.0 else it) }
            if (raw == null || raw.isNull || raw.stringOrNull() == "") return Text("Unknown")
            return Text(jsString(raw))
        }
    }
}

/** helpers.ts `groups`: the rows by key, keys in first-seen order. */
private fun groups(rows: List<OpenUIValue>, key: FieldReader): Map<GroupKey, List<OpenUIValue>> {
    val out = LinkedHashMap<GroupKey, MutableList<OpenUIValue>>()
    for (row in rows) out.getOrPut(GroupKey.of(key.read(row))) { ArrayList() }.add(row)
    return out
}

/** helpers.ts `aggregate` with data.ts `defaultAgg`: the sum of field by default, the row count without a field. */
private class Aggregate(field: String?, agg: Agg?) {
    val mode: Agg = agg ?: if (field.isNullOrEmpty()) Agg.count else Agg.sum
    private val reader = FieldReader(field ?: "")

    operator fun invoke(rows: List<OpenUIValue>): Double {
        if (mode == Agg.count) return rows.size.toDouble()
        val values = rows.mapNotNull { toNum(reader.read(it)) }
        if (values.isEmpty()) return 0.0
        return when (mode) {
            Agg.min -> values.reduce(::minOf)
            Agg.max -> values.reduce(::maxOf)
            Agg.avg -> values.sum() / values.size
            else -> values.sum()
        }
    }
}

/**
 * A copy of each row with `field` set to its number (`{...row, [field]: n}`: an array or a string
 * spreads its indexes, other values nothing); field "" gives the numbers themselves.
 */
private fun mapField(rows: List<OpenUIValue>, field: String, values: List<Double>): List<OpenUIValue> {
    if (field.isEmpty()) return values.map { OpenUIValue.of(it) }
    return rows.zip(values) { row, n ->
        val entries = when {
            row is OpenUIObject -> row.keys.map { it to (row[it] ?: OpenUIValue.NULL) }
            row is OpenUIArray -> row.items.mapIndexed { i, item -> i.toString() to item }
            row.stringOrNull() != null -> row.stringOrNull().orEmpty().mapIndexed { i, c -> i.toString() to OpenUIValue.of(c.toString()) }
            else -> emptyList()
        }
        OpenUIObject(entries + (field to OpenUIValue.of(n)))
    }
}

/** data.ts's day of a row's date: null when it is not a string or a number or does not parse; NaN when the instant is valid but its local midnight is outside Date.UTC's range. */
private fun dataDay(value: OpenUIValue, zone: ZoneId): Double? {
    val input = value.stringOrNull()?.let(TextOrNumber::Text) ?: value.numberOrNull()?.let(TextOrNumber::Num) ?: return null
    val parsed = try {
        parseDate(input, zone)
    } catch (e: FunctionError) {
        return null
    }
    return parsed.day?.toDouble() ?: Double.NaN
}

/** data.ts `periodStart`: the Monday of a week, the first of a month. */
private fun periodStart(day: Long, unit: BucketUnit): Long = when (unit) {
    BucketUnit.day -> day
    BucketUnit.week -> mondayOf(day)
    BucketUnit.month -> LocalDate.ofEpochDay(day).let { dayOf(it.utcYear, it.monthValue.toLong(), 1) }
}

/** data.ts `nextPeriod`; a month steps through Date.UTC, which reads years 0 through 99 as 19xx. */
private fun nextPeriod(start: Long, unit: BucketUnit): Long = when (unit) {
    BucketUnit.day -> start + 1
    BucketUnit.week -> start + 7
    BucketUnit.month -> LocalDate.ofEpochDay(start).let { dayOf(it.utcYear, it.monthValue + 1L, 1) }
}

/**
 * The month periods upstream's walk from [first] jumps over: once it reaches a month of the years 0
 * through 99, Date.UTC moves it to the next month of 19xx. Days and weeks are never skipped.
 */
private fun skippedByWalk(first: Long, last: Long, unit: BucketUnit): LongRange {
    if (unit != BucketUnit.month) return LongRange.EMPTY
    val yearZero = dayOf(0, 1, 1)
    val entry = maxOf(first, yearZero)
    val date = LocalDate.ofEpochDay(entry)
    if (entry > last || date.year !in 0..99) return LongRange.EMPTY
    return (entry + 1) until nextPeriod(entry, unit)
}

/** data.ts `compare`: numbers by value; a "YYYY-MM-DD" or ISO date against another date or a timestamp by day; anything else as text. */
private fun compare(a: OpenUIValue, b: OpenUIValue, zone: ZoneId): Double {
    val x = toNum(a)
    val y = toNum(b)
    if (x != null && y != null) return x - y
    val aIso = isIsoDate(a)
    val bIso = isIsoDate(b)
    if ((aIso || bIso) && (aIso || x != null) && (bIso || y != null)) {
        val left = dataDay(a, zone)
        val right = dataDay(b, zone)
        // Not a real date after all: compared as text below.
        if (left != null && right != null) return left - right
    }
    val s = jsString(a)
    val t = jsString(b)
    return s.compareTo(t).coerceIn(-1, 1).toDouble()
}

private val ISO_DATE = Regex("""^\d{4}-\d{2}-\d{2}""")

/** data.ts `isoDate`: text starting "YYYY-MM-DD" once trimmed. */
private fun isIsoDate(value: OpenUIValue): Boolean = value.stringOrNull()?.let { ISO_DATE.containsMatchIn(it.jsTrim()) } == true
