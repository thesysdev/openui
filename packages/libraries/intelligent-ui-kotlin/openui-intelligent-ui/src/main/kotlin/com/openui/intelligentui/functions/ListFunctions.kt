// Lists: copy, search and reshape the lists held in $variables. Upstream's lib/functions/lists.ts,
// in its order. Each KDoc summary is upstream's description, verbatim: the model reads it.
package com.openui.intelligentui.functions

import com.openui.annotations.OpenUIFunction
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.truncate

// `any[] | string` (Includes' and Slice's list, Slice's result). Plain comments on the helper
// types: a KDoc could reach the spec.
internal sealed interface ListOrText {
    @JvmInline value class Items(val v: List<OpenUIValue>) : ListOrText

    @JvmInline value class Text(val v: String) : ListOrText
}

/** Copy of the list with item added at the end */
@OpenUIFunction
internal fun append(list: List<OpenUIValue>, item: OpenUIValue): List<OpenUIValue> {
    checkLength(list.size, adding = 1)
    return list + item
}

/** Copy of the list with item added at the start */
@OpenUIFunction
internal fun prepend(list: List<OpenUIValue>, item: OpenUIValue): List<OpenUIValue> {
    checkLength(list.size, adding = 1)
    return listOf(item) + list
}

/** Joins two lists */
@OpenUIFunction
internal fun concat(list: List<OpenUIValue>, more: List<OpenUIValue>): List<OpenUIValue> {
    checkLength(list.size, adding = more.size)
    return list + more
}

/** Copy without the items whose field equals value; field "" compares the items themselves */
@OpenUIFunction
internal fun remove(list: List<OpenUIValue>, field: String, value: OpenUIValue): List<OpenUIValue> =
    list.filterNot(matchField(field, value))

/** Copy without the item at index (0-based; negative counts from the end) */
@OpenUIFunction
internal fun removeAt(list: List<OpenUIValue>, index: Double): List<OpenUIValue> {
    val at = truncate(index)
    val i = if (at < 0) list.size + at else at
    return list.filterIndexed { j, _ -> j.toDouble() != i }
}

/** Copy where items whose field equals value get setField set to setValue */
@OpenUIFunction
internal fun update(list: List<OpenUIValue>, field: String, value: OpenUIValue, setField: String, setValue: OpenUIValue): List<OpenUIValue> {
    val matches = matchField(field, value)
    // {...item, [setField]: setValue}: an existing key keeps its place.
    return list.map { item ->
        if (item !is OpenUIObject || !matches(item)) item
        else OpenUIObject(item.keys.map { it to (item[it] ?: OpenUIValue.NULL) } + (setField to setValue))
    }
}

/** Adds item if missing, removes it if present (a set of strings or numbers) */
@OpenUIFunction
internal fun toggle(list: List<OpenUIValue>, item: OpenUIValue): List<OpenUIValue> {
    val key = sameKey(item)
    val kept = list.filter { sameKey(it) != key }
    return if (kept.size == list.size) list + item else kept
}

/** True if the list has item, or the text contains it */
@OpenUIFunction
internal fun includes(list: ListOrText, item: OpenUIValue): Boolean = when (list) {
    is ListOrText.Text -> list.v.contains(jsString(item))
    is ListOrText.Items -> sameKey(item).let { key -> list.v.any { sameKey(it) == key } }
}

/** First item whose field equals value, or null */
@OpenUIFunction
internal fun find(list: List<OpenUIValue>, field: String, value: OpenUIValue): OpenUIValue =
    list.firstOrNull(matchField(field, value)) ?: OpenUIValue.NULL

/** Index of item in the list, or -1 */
@OpenUIFunction
internal fun indexOf(list: List<OpenUIValue>, item: OpenUIValue): Double {
    val key = sameKey(item)
    return list.indexOfFirst { sameKey(it) == key }.toDouble()
}

/** The first n items; a negative n takes the last n */
@OpenUIFunction
internal fun take(list: List<OpenUIValue>, n: Double): List<OpenUIValue> {
    // JavaScript keeps -0 a non-negative count: Math.trunc(-0.5) takes nothing.
    val k = truncate(n)
    val count = clampedCount(k, list.size)
    return if (k >= 0) list.take(count) else list.takeLast(-count)
}

/** Items, or characters of text, from start up to end (not included); negative counts from the end */
@OpenUIFunction
internal fun slice(list: ListOrText, start: Double, end: Double? = null): ListOrText {
    fun bounds(length: Int): IntRange {
        fun index(n: Double): Int = clampedCount(n, length).let { if (it < 0) length + it else it }
        val lower = index(start)
        return lower until maxOf(lower, end?.let(::index) ?: length)
    }
    return when (list) {
        is ListOrText.Items -> ListOrText.Items(list.v.slice(bounds(list.v.size)))
        // JavaScript slices UTF-16 code units, as a Kotlin String does.
        is ListOrText.Text -> ListOrText.Text(list.v.substring(bounds(list.v.length)))
    }
}

/** Distinct items in first-seen order */
@OpenUIFunction
internal fun unique(list: List<OpenUIValue>): List<OpenUIValue> {
    // Equal as @Includes and @Toggle see it: primitives when String(item) is (1 and "1", null and
    // "null"), containers by value, whatever their key order.
    val primitives = HashSet<String>()
    val containers = HashSet<String>()
    return list.filter { item -> primitiveText(item)?.let(primitives::add) ?: containers.add(sameKey(item)) }
}

/** Copy in reverse order */
@OpenUIFunction
internal fun reverse(list: List<OpenUIValue>): List<OpenUIValue> = list.asReversed().toList()

/** Numbers from start up to end (not included) by step (default 1), e.g. @Range(0, 3) is [0, 1, 2] */
@OpenUIFunction
internal fun range(start: Double, end: Double, step: Double? = null): List<Double> {
    val by = step ?: 1.0
    if (by == 0.0 || !by.isFinite()) throw FunctionError("step must be a non-zero number")
    val count = maxOf(0.0, ceil((end - start) / by))
    if (count > MAX_ITEMS) tooMany()
    val whole = start == floor(start) && by == floor(by)
    // Rounding keeps fractional steps clean: 0.1 * 3 is 0.30000000000000004.
    return List(count.toInt()) { i -> (start + i * by).let { if (whole) it else precision12(it) } }
}

/** A random item, or null for an empty list; draws anew each time, so call it inside @Set */
@OpenUIFunction
internal fun pick(list: List<OpenUIValue>): OpenUIValue =
    if (list.isEmpty()) OpenUIValue.NULL else list[drawIndex(list.size)]

/** Copy in random order; call it inside @Set */
@OpenUIFunction
internal fun shuffle(list: List<OpenUIValue>): List<OpenUIValue> {
    // Fisher-Yates from the end, one draw per step, as upstream.
    val out = list.toMutableList()
    for (size in out.size downTo 2) {
        val j = drawIndex(size)
        out[size - 1] = out[j].also { out[j] = out[size - 1] }
    }
    return out
}

/** One list from a list of lists, e.g. [[1, 2], [3]] is [1, 2, 3] */
@OpenUIFunction
internal fun flatten(list: List<OpenUIValue>): List<OpenUIValue> {
    val out = ArrayList<OpenUIValue>()
    for (item in list) {
        val items = (item as? OpenUIArray)?.items ?: listOf(item)
        checkLength(out.size, adding = items.size)
        out.addAll(items)
    }
    return out
}

/** The list cut into lists of size items, e.g. for weeks of 7 days or pages */
@OpenUIFunction
internal fun chunk(list: List<OpenUIValue>, size: Double): List<List<OpenUIValue>> {
    val n = truncate(size)
    if (n < 1) throw FunctionError("size must be 1 or more")
    return list.chunked(clampedCount(n, list.size).coerceAtLeast(1))
}

// ---- Shared by the list functions ----

/** A truncated JavaScript count clamped to ±[length], so it converts to Int safely. */
internal fun clampedCount(number: Double, length: Int): Int = truncate(number).coerceIn(-length.toDouble(), length.toDouble()).toInt()

/** `Math.floor(Math.random() * count)`, from the function environment's draws. */
internal fun drawIndex(count: Int): Int {
    val draw = FunctionEnvironment.current().random()
    val index = floor(draw * count)
    if (!(draw >= 0.0 && draw < 1.0) || index >= count) throw FunctionError("random draw must be in [0, 1)")
    return index.toInt()
}
