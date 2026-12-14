package com.openui.intelligentui.media.chart

import com.openui.intelligentui.functions.jsText
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue

public enum class ChartKind { bar, line, area, pie, donut, scatter }
public enum class ChartFormat { number, percent }

internal data class ChartRow(
    val label: String,
    val x: Double,
    /** Values in [ChartData.seriesKeys] order, including implicit zeros. */
    val values: List<Double>,
)

internal data class ChartSlice(val rowIndex: Int, val label: String, val value: Double)

internal data class ChartData(
    val kind: ChartKind,
    val categoryKey: String,
    val seriesKeys: List<String>,
    val rows: List<ChartRow>,
    /** Distinct categorical labels in first-occurrence order. */
    val categories: List<String>,
    /** Descending values, with input order preserved for ties. */
    val slices: List<ChartSlice>,
    val stacked: Boolean,
    val height: Double?,
    val format: ChartFormat,
    val paletteSize: Int,
) {
    /** Updates the hidden legend keys, allowing the last visible entry to stay visible. */
    fun toggleLegend(key: String, hidden: Set<String>): Set<String> {
        val keys = if (kind.isPolar) slices.map { it.label }.distinct() else seriesKeys.distinct()
        val live = hidden.intersect(keys.toSet())
        return when {
            key in live -> live - key
            key in keys && keys.size - live.size > 1 -> live + key
            else -> live
        }
    }
}

internal val ChartKind.isPolar: Boolean get() = this == ChartKind.pie || this == ChartKind.donut

/** Reads an evaluated Chart data array. Returns null when the chart takes no layout space. */
internal fun chartData(
    kind: ChartKind,
    data: OpenUIValue,
    x: String? = null,
    series: List<String>? = null,
    format: ChartFormat? = null,
    stacked: Boolean? = null,
    height: Double? = null,
): ChartData? = chartData(kind, (data as? OpenUIArray)?.items.orEmpty(), x, series, format, stacked, height)

/** Reads Chart rows when the component decoder already provides a list of evaluated values. */
internal fun chartData(
    kind: ChartKind,
    data: List<OpenUIValue>,
    x: String? = null,
    series: List<String>? = null,
    format: ChartFormat? = null,
    stacked: Boolean? = null,
    height: Double? = null,
): ChartData? {
    val objects = data.mapNotNull { row ->
        when (row) {
            is OpenUIObject -> row
            is OpenUIArray -> OpenUIObject(row.items.mapIndexed { index, value -> index.toString() to value })
            else -> null
        }
    }
    val first = objects.firstOrNull() ?: return null
    val keys = objectKeys(first.keys)
    val category = x?.takeIf { it.isNotEmpty() }
        ?: keys.firstOrNull { first[it]?.stringOrNull() != null }
        ?: keys.firstOrNull().orEmpty()
    if (category.isEmpty()) return null
    val selected = series?.takeIf { it.isNotEmpty() }?.toList()
        ?: keys.filter { it != category && first[it]?.numberOrNull() != null }
    val valueKeys = when {
        kind.isPolar -> listOf(selected.firstOrNull().orEmpty())
        kind == ChartKind.scatter -> selected
        else -> objectKeys(selected.distinct().filter { it != category && it != "__proto__" })
    }
    val narrowedCategory = category in selected && !kind.isPolar && kind != ChartKind.scatter
    val rows = objects.map { row ->
        val cell = row[category]
        val label = when {
            kind.isPolar -> cell?.toJsString(65_536) ?: "undefined"
            narrowedCategory -> jsText(cell?.numberOrNull() ?: 0.0)
            else -> cell?.stringOrNull() ?: cell?.numberOrNull()?.let(::jsText).orEmpty()
        }
        val values = valueKeys.map { key ->
            val raw = if (kind.isPolar || kind == ChartKind.scatter) jsNumber(row[key]) else row[key]?.numberOrNull() ?: 0.0
            if (!raw.isNaN() && raw != 0.0 && (kind.isPolar || raw.isFinite())) raw else 0.0
        }
        ChartRow(label, if (kind == ChartKind.scatter) jsNumber(cell) else 0.0, values)
    }
    val slices = if (kind.isPolar) rows.mapIndexed { index, row ->
        ChartSlice(index, row.label, row.values.first())
    }.sortedByDescending { it.value } else emptyList()
    return ChartData(kind, category, valueKeys, rows,
        if (kind.isPolar || kind == ChartKind.scatter) emptyList() else rows.map { it.label }.distinct(),
        slices, stacked == true && (kind == ChartKind.bar || kind == ChartKind.area),
        height?.takeIf { !kind.isPolar && it.isFinite() }?.coerceAtLeast(0.0),
        if (kind.isPolar) format ?: ChartFormat.number else ChartFormat.number,
        maxOf(1, selected.size))
}

private fun objectKeys(keys: List<String>): List<String> {
    val (indices, names) = keys.partition { key ->
        val number = key.toLongOrNull()
        number != null && number in 0 until 4_294_967_295L && key == number.toString()
    }
    return indices.sortedBy { it.toLong() } + names
}

/** JavaScript's `Number(value)`: null 0, a boolean 0 or 1, a string as [jsNumber] reads it. */
private fun jsNumber(value: OpenUIValue?): Double {
    if (value == null || value.isNull) return 0.0
    value.numberOrNull()?.let { return it }
    value.boolOrNull()?.let { return if (it) 1.0 else 0.0 }
    return com.openui.intelligentui.jsNumber(value.toJsString(65_536))
}

