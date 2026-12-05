package com.openui.lang

import java.text.Collator
import java.util.Locale

/**
 * `Array.prototype.sort` as V8 runs it (native): undefined last, then TimSort. Arrays shorter than
 * 64 are one natural run extended by binary insertion, exactly as V8 does, so an inconsistent
 * comparator gives V8's order; longer arrays use a stable merge sort that never throws (a platform
 * sort may throw on a comparator that breaks its contract, so none is used on JS comparators).
 */
internal object JsSort {
    fun interface Compare { fun compare(a: Lowered, b: Lowered): Double }

    fun sort(items: Array<Lowered>, compare: Compare): Array<Lowered> {
        val defined = ArrayList<Lowered>(items.size)
        var undefinedCount = 0
        for (v in items) if (v === Lowered.UNDEFINED || (v.pv as? OpenUIValue.Null)?.isAbsent == true) undefinedCount++ else defined.add(v)
        val a = defined.toTypedArray()
        if (a.size >= 2) { if (a.size < 64) smallSort(a, compare) else mergeSort(a, compare) }
        if (undefinedCount == 0) return a
        return Array(items.size) { if (it < a.size) a[it] else Lowered.UNDEFINED }
    }

    private fun smallSort(a: Array<Lowered>, compare: Compare) {
        val run = countAndMakeRun(a, 0, a.size, compare)
        binaryInsertion(a, 0, run, a.size, compare)
    }

    private fun countAndMakeRun(a: Array<Lowered>, lowArg: Int, high: Int, compare: Compare): Int {
        val low = lowArg + 1
        if (low == high) return 1
        var runLength = 2
        val descending = compare.compare(a[low], a[low - 1]) < 0
        var previous = a[low]
        var idx = low + 1
        while (idx < high) {
            val current = a[idx]
            val order = compare.compare(current, previous)
            if (descending) { if (order >= 0) break } else { if (order < 0) break }
            previous = current
            runLength++
            idx++
        }
        if (descending) {
            var lo = lowArg
            var hi = lowArg + runLength - 1
            while (lo < hi) { val t = a[lo]; a[lo] = a[hi]; a[hi] = t; lo++; hi-- }
        }
        return runLength
    }

    private fun binaryInsertion(a: Array<Lowered>, low: Int, startArg: Int, high: Int, compare: Compare) {
        var start = low + startArg
        while (start < high) {
            var left = low
            var right = start
            val pivot = a[start]
            while (left < right) {
                val mid = left + ((right - left) shr 1)
                if (compare.compare(pivot, a[mid]) < 0) right = mid else left = mid + 1
            }
            var p = start
            while (p > left) { a[p] = a[p - 1]; p-- }
            a[left] = pivot
            start++
        }
    }

    private fun mergeSort(a: Array<Lowered>, compare: Compare) {
        val tmp = arrayOfNulls<Lowered>(a.size)
        var width = 1
        while (width < a.size) {
            var lo = 0
            while (lo < a.size - width) {
                val mid = lo + width
                val hi = minOf(lo + 2 * width, a.size)
                var i = lo
                var j = mid
                var k = lo
                while (i < mid && j < hi) { if (compare.compare(a[j], a[i]) < 0) tmp[k++] = a[j++] else tmp[k++] = a[i++] }
                while (i < mid) tmp[k++] = a[i++]
                while (j < hi) tmp[k++] = a[j++]
                for (x in lo until hi) a[x] = tmp[x]!!
                lo += 2 * width
            }
            width *= 2
        }
    }
}

/**
 * `String.prototype.localeCompare` in the user's locale (the default locale, as a browser uses the user's
 * language: Swedish sorts ä after z); one instance per evaluation (no shared collator).
 */
internal class LocaleCompare {
    private val collator: Collator = Collator.getInstance(Locale.getDefault()).also {
        it.strength = Collator.TERTIARY
        it.decomposition = Collator.CANONICAL_DECOMPOSITION
    }

    fun compare(a: String, b: String): Int {
        val c = collator.compare(a, b)
        return if (c < 0) -1 else if (c > 0) 1 else 0
    }
}
