package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.geometry.Offset
import com.openui.intelligentui.media.chart.ChartKind
import com.openui.intelligentui.media.chart.ChartPoint
import com.openui.intelligentui.media.chart.chartData
import com.openui.intelligentui.media.chart.geometry
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class ChartViewTest {
    @Test
    fun allUpstreamChartExamplesRender() {
        val kinds = listOf("Bar", "Bar", "Line", "Area", "Scatter", "Pie", "Donut")
        kinds.forEachIndexed { index, kind ->
            screen {
                show(Render.example("Chart-${index + 1}"))
                assertEquals(emptyList(), lastErrors.map { it.message })
                assertTrue(nodes().any { description(it).startsWith("$kind chart") })
            }
        }
    }

    @Test
    fun tappingThePlotShowsValuesAndLegendTogglesFilterThem() = screen {
        show("""root = Col([Chart("bar", [{month: "April", sales: 25, costs: 12}])])""")
        assertEquals(emptyList(), lastErrors.map { it.message })
        val plot = nodes().first { description(it).startsWith("Bar chart") }.boundsInRoot
        tap(Offset(plot.center.x / 2, plot.center.y / 2))
        // The tooltip: the category, then each series' name and value.
        assertTrue(texts().containsAll(listOf("April", "sales", "25", "costs", "12")), texts().toString())
        click("sales")
        tap(Offset(plot.center.x / 2, plot.center.y / 2))
        assertTrue(texts().containsAll(listOf("April", "costs", "12")) && "25" !in texts(), texts().toString())
        click("costs")
        assertTrue(nodes().any { description(it).endsWith(", costs") })
    }

    @Test
    fun pivotResultFeedsAChartWithNumericSeries() = screen {
        show("""
            root = Col([Chart("bar", @Pivot(rows, "month", "source", "amount"))])
            rows = [{month: "Jan", source: "web", amount: 8}]
        """.trimIndent())
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue("web" in texts(), texts().toString())
    }

    @Test
    fun duplicateCategoriesHitTheFirstRowOfTheSelectedCategory() {
        val model = checkNotNull(chartData(ChartKind.bar, OpenUIValue.fromJson(
            """[{"name":"A","value":1},{"name":"A","value":2},{"name":"B","value":3}]""",
        )))
        val hit = model.geometry(200f, 100f).hit(ChartPoint(150f, 50f))
        assertEquals(2, hit?.rowIndex)
        assertEquals("B\nvalue: 3", hit?.text)
    }

    @Test
    fun duplicatePolarLabelsDoNotAllowHidingEverySlice() {
        val model = checkNotNull(chartData(ChartKind.pie, OpenUIValue.fromJson(
            """[{"name":"A","value":1},{"name":"A","value":2}]""",
        )))
        assertEquals(emptySet(), model.toggleLegend("A", emptySet()))
    }
}
