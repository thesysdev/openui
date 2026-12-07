package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.intelligentui.functions.TextOrNumber
import com.openui.intelligentui.media.chart.ChartFormat
import com.openui.intelligentui.media.chart.ChartKind
import com.openui.intelligentui.media.chart.ChartView
import com.openui.intelligentui.media.chart.chartData

/** Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: "percent" shows each slice as a share of the total, "number" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves. */
@OpenUIName("Chart")
@OpenUIComponent
@Composable
public fun OIUChart(
    type: ChartKind,
    data: List<Map<String, TextOrNumber>>,
    modifier: Modifier = Modifier,
    x: String? = null,
    series: List<String>? = null,
    format: ChartFormat? = null,
    stacked: Boolean? = null,
    height: Double? = null,
) {
    val rows = remember(data, data.map { it.keys.toList() }) {
        data.map { row ->
            OpenUIObject(row.entries.map { (key, value) ->
                key to when (value) {
                    is TextOrNumber.Text -> OpenUIValue.of(value.v)
                    is TextOrNumber.Num -> OpenUIValue.of(value.v)
                }
            })
        }
    }
    val model = remember(type, rows, x, series, format, stacked, height) {
        chartData(type, rows, x, series, format, stacked, height)
    } ?: return
    ChartView(model, modifier)
}
