package com.openui.intelligentui.media.chart

import com.openui.lang.OpenUIValue
import kotlin.math.PI
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

internal class ChartLogicTest {
    private fun chart(
        kind: ChartKind,
        json: String,
        x: String? = null,
        series: List<String>? = null,
        format: ChartFormat? = null,
        stacked: Boolean? = null,
        height: Double? = null,
    ): ChartData = assertNotNull(chartData(kind, OpenUIValue.fromJson(json), x, series, format, stacked, height))

    @Test
    fun defaultsAndImplicitZerosComeFromTheFirstRow() {
        val data = chart(ChartKind.bar, """[{"year":"2023","a":1,"b":"x","c":2},{"year":"2024","c":4,"d":9}]""")
        assertEquals("year", data.categoryKey)
        assertEquals(listOf("a", "c"), data.seriesKeys)
        assertEquals(listOf("2023", "2024"), data.categories)
        assertEquals(listOf(0.0, 4.0), data.rows[1].values)
    }

    @Test
    fun canonicalObjectIndexKeysComeFirst() {
        val data = chart(ChartKind.line, """[{"name":"a","10":1,"02":2,"2":2,"4294967295":4}]""")
        assertEquals(listOf("2", "10", "02", "4294967295"), data.seriesKeys)
        assertEquals("2", chart(ChartKind.line, """[{"10":1,"2":2}]""").categoryKey)
    }

    @Test
    fun explicitSeriesCategoryAndHeight() {
        val data = chart(ChartKind.area, """[{"m":"Jan","a":1,"b":2}]""", "m", listOf("b"), stacked = true, height = 120.0)
        assertEquals(listOf("b"), data.seriesKeys)
        assertTrue(data.stacked)
        assertEquals(120.0, data.height)
        assertNull(chart(ChartKind.donut, """[{"m":"Jan","a":1}]""", height = 120.0).height)
    }

    @Test
    fun missingRowsOrCategoryTakeNoSpace() {
        assertNull(chartData(ChartKind.bar, OpenUIValue.fromJson("[]")))
        assertNull(chartData(ChartKind.pie, OpenUIValue.fromJson("[{}]")))
        assertNull(chartData(ChartKind.line, OpenUIValue.fromJson("[null,4]"), x = "x"))
        assertEquals("a", chart(ChartKind.bar, """[{"a":1}]""").categoryKey)
    }

    @Test
    fun stackedBarsDivergeBySign() {
        val data = chart(ChartKind.bar, """[{"x":"A","a":2,"b":-3,"c":4}]""", stacked = true)
        val plot = data.geometry(100f, 200f) as CartesianGeometry
        assertEquals(listOf(0.0 to 2.0, -3.0 to 0.0, 2.0 to 6.0), plot.bars.map { it.start to it.end })
        assertEquals(plot.bars[0].bounds.bottom, plot.bars[1].bounds.top)
        assertEquals(plot.bars[0].bounds.top, plot.bars[2].bounds.bottom)
        assertTrue(plot.yScale.minimum <= -3 && plot.yScale.maximum >= 6)
        assertEquals("A\na: 2\nb: -3\nc: 4", plot.hit(ChartPoint(50f, 100f))?.text)
    }

    @Test
    fun groupedBarsAndAreaUseVisibleSeries() {
        val rows = """[{"x":"A","a":2,"b":-3},{"x":"B","a":4,"b":"5"}]"""
        val grouped = chart(ChartKind.bar, rows).geometry(200f, 100f) as CartesianGeometry
        assertTrue(grouped.bars[0].bounds.right < grouped.bars[1].bounds.left)
        assertEquals(16f, grouped.bars[0].bounds.right - grouped.bars[0].bounds.left)
        assertEquals(3, grouped.bars.size)
        val area = chart(ChartKind.area, rows, stacked = true)
        val plot = area.geometry(200f, 100f) as CartesianGeometry
        assertEquals(plot.curves[0].points, plot.curves[1].baseline)
        assertTrue(plot.curves[1].points[0].y > plot.curves[1].baseline[0].y)
        val hidden = area.toggleLegend("a", emptySet())
        assertEquals(hidden, area.toggleLegend("b", hidden))
        val filtered = area.geometry(200f, 100f, hidden) as CartesianGeometry
        assertEquals(listOf(1), filtered.curves.map { it.seriesIndex })
        assertEquals("A\nb: -3", filtered.hit(ChartPoint(50f, 50f))?.text)
        val line = chart(ChartKind.line, rows, stacked = true).geometry(200f, 100f) as CartesianGeometry
        assertTrue(line.curves.all { it.baseline.isEmpty() })
        assertEquals(2, line.curves[0].points.size)
    }

    @Test
    fun scatterCoercesNumericStringsAndFindsTheNearestPoint() {
        val data = chart(ChartKind.scatter, """[{"x":"1","y":" 2 "},{"x":3,"y":"0x10"},{"x":"bad","y":1},{"x":"0b10","y":"0o11"}]""",
            "x", listOf("y"))
        assertEquals(listOf(2.0, 16.0, 1.0, 9.0), data.rows.map { it.values.single() })
        assertEquals(listOf(1.0, 3.0, 2.0), data.rows.map { it.x }.filter { it.isFinite() })
        val plot = data.geometry(300f, 300f) as CartesianGeometry
        assertEquals(3, plot.dots.size)
        val first = plot.dots.first()
        assertEquals("y\nX: 1\nY: 2", plot.hit(first.position)?.text)
        assertNull(plot.hit(ChartPoint(300f, 300f)))
        val overlap = chart(ChartKind.scatter, """[{"x":1,"a":2,"b":2}]""", "x")
            .geometry(300f, 300f) as CartesianGeometry
        assertEquals(1, overlap.dots.single().hit.seriesIndex)
        assertEquals(0, overlap.hit(overlap.dots.single().position)?.seriesIndex)
    }

    @Test
    fun paletteFollowsTheWrapperRotation() {
        for (count in listOf(1, 2, 3, 4, 8)) {
            assertEquals((0 until count).map { it % 6 }, (0 until count).map { paletteIndex(it, count, count) })
        }
    }

    @Test
    fun slicesSortAndFormatVisibleShares() {
        val data = chart(ChartKind.pie, """[{"k":"a","v":1},{"k":"b","v":3},{"k":"c","v":0}]""", format = ChartFormat.percent)
        assertEquals(listOf("b", "a", "c"), data.slices.map { it.label })
        val plot = data.geometry(200f, 200f) as PolarGeometry
        assertEquals(listOf(0, 1, 2), plot.legend.map { it.colorIndex })
        assertEquals(listOf("75.0%", "25.0%", "0.0%"), plot.legend.map { it.value })
        assertEquals("a\n25.0%", plot.sectors[1].hit.text)
        val hidden = data.toggleLegend("b", data.toggleLegend("a", emptySet()))
        assertEquals(hidden, data.toggleLegend("c", hidden))
        val filtered = data.geometry(200f, 200f, setOf("a")) as PolarGeometry
        assertEquals("100.0%", filtered.legend.first().value)
    }

    @Test
    fun donutCoversTheTurnAndHitTestsItsPaint() {
        val data = chart(ChartKind.donut, """[{"k":"a","v":1},{"k":"b","v":1}]""")
        val plot = data.geometry(200f, 200f) as PolarGeometry
        assertEquals(2, plot.sectors.size)
        val last = plot.sectors.last().arc
        assertEquals(2 * PI, last.start + last.sweep, 1e-9)
        assertEquals("a\n1", plot.hit(ChartPoint(180f, 100f))?.text)
        assertEquals("b\n1", plot.hit(ChartPoint(20f, 100f))?.text)
        assertNull(plot.hit(ChartPoint(100f, 100f)))
        assertNull(plot.hit(ChartPoint(100f, 20f)))
        assertNull(plot.hit(ChartPoint(199f, 199f)))
    }

    @Test
    fun anAxisEndsNearItsDataWithAboutSixTicks() {
        // The domain is rounded to a tenth of its span; the ticks are fewer and rounder, so the last
        // one can sit below the domain's end.
        val temperature = niceChartScale(0.0, 27.0)
        assertEquals(28.0, temperature.maximum)
        assertEquals(listOf(0.0, 5.0, 10.0, 15.0, 20.0, 25.0), temperature.tickValues)
        assertEquals(listOf(0.0, 100.0, 200.0, 300.0, 400.0, 500.0), niceChartScale(0.0, 500.0).tickValues)
        val energy = niceChartScale(0.0, 90.0)
        assertEquals(90.0, energy.maximum)
        assertEquals(listOf(0.0, 20.0, 40.0, 60.0, 80.0), energy.tickValues)
        assertEquals(listOf(50.0, 55.0, 60.0, 65.0, 70.0, 75.0, 80.0, 85.0, 90.0), niceChartScale(50.0, 88.0).tickValues)
        assertEquals(6, yTickCount(260f))
        assertEquals(2, yTickCount(0f))
    }

    @Test
    fun aStackIsRoundedAtItsOuterEndsOnly() {
        val stacked = chart(ChartKind.bar, """[{"x":"A","a":2,"b":-3,"c":4}]""", stacked = true).geometry(100f, 200f) as CartesianGeometry
        assertEquals(listOf(0, -1, 1), stacked.bars.map { it.roundedEnd })
        val grouped = chart(ChartKind.bar, """[{"x":"A","a":2,"b":-3}]""").geometry(200f, 100f) as CartesianGeometry
        assertEquals(listOf(1, -1), grouped.bars.map { it.roundedEnd })
    }

    @Test
    fun aSmoothCurveNeverOvershootsItsPoints() {
        // Flat where the line turns, and a straight line through two points.
        val turn = monotoneSlopes(listOf(ChartPoint(0f, 0f), ChartPoint(10f, 10f), ChartPoint(20f, 0f)))
        assertEquals(0f, turn[1])
        assertEquals(listOf(1f, 1f), monotoneSlopes(listOf(ChartPoint(0f, 0f), ChartPoint(10f, 10f))).toList())
        val rising = monotoneSlopes(listOf(ChartPoint(0f, 0f), ChartPoint(10f, 1f), ChartPoint(20f, 10f), ChartPoint(30f, 11f)))
        assertTrue(rising.all { it >= 0f }, rising.toList().toString())
    }

    @Test
    fun aLineKeepsHalfACategoryClearAtEachEndAndHitsTheNearestPoint() {
        val rows = """[{"x":"A","a":1},{"x":"B","a":2},{"x":"C","a":3}]"""
        val line = chart(ChartKind.line, rows).geometry(272f, 100f, slot = 72f) as CartesianGeometry
        assertEquals(listOf(36f, 136f, 236f), line.curves.single().points.map { it.x })
        assertEquals(listOf(36f, 136f, 236f), line.xTicks.map { it.position })
        assertEquals("A", line.hit(ChartPoint(86f, 50f))?.label)
        assertEquals("B", line.hit(ChartPoint(87f, 50f))?.label)
        assertEquals("C", line.hit(ChartPoint(272f, 50f))?.label)
        // Bars stay in equal bands across the plot, whatever a category is given.
        val bars = chart(ChartKind.bar, rows).geometry(300f, 100f, slot = 72f) as CartesianGeometry
        assertEquals(listOf(50f, 150f, 250f), bars.xTicks.map { it.position })
        assertEquals(50f, chart(ChartKind.line, """[{"x":"A","a":1}]""").geometry(100f, 100f, slot = 72f)
            .let { it as CartesianGeometry }.curves.single().points.single().x)
    }

    @Test
    fun aHitCarriesItsTooltipInParts() {
        val bars = chart(ChartKind.bar, """[{"x":"A","a":1234.5,"b":250000}]""").geometry(200f, 100f) as CartesianGeometry
        val hit = assertNotNull(bars.hit(ChartPoint(100f, 50f)))
        assertEquals("A", hit.label)
        assertEquals(listOf("a" to "1,234.5", "b" to "250K"), hit.items.map { it.name to it.value })
        assertEquals(bars.legend.map { it.colorIndex }, hit.items.map { it.colorIndex })
        val dots = chart(ChartKind.scatter, """[{"x":1,"y":2}]""", "x", listOf("y")).geometry(300f, 300f) as CartesianGeometry
        assertEquals(listOf("X" to "1", "Y" to "2"), dots.dots.single().hit.items.map { it.name to it.value })
        val pie = chart(ChartKind.pie, """[{"k":"a","v":1},{"k":"b","v":3}]""", format = ChartFormat.percent).geometry(200f, 200f) as PolarGeometry
        assertEquals("b" to listOf("v" to "75.0%"), pie.sectors.first().hit.let { it.label to it.items.map { item -> item.name to item.value } })
    }

    @Test
    fun aDonutHasAThinBandAroundASmallHole() {
        val donut = chart(ChartKind.donut, """[{"k":"a","v":1},{"k":"b","v":1}]""").geometry(200f, 200f) as PolarGeometry
        assertEquals(donut.outerRadius * 0.9f, donut.bandRadius)
        assertEquals(donut.bandRadius * 0.28f, donut.innerRadius)
        val pie = chart(ChartKind.pie, """[{"k":"a","v":1},{"k":"b","v":1}]""").geometry(200f, 200f) as PolarGeometry
        assertEquals(0f, pie.bandRadius)
    }

    @Test
    fun niceTicksAndFormatsCoverSmallAndLargeValues() {
        val axis = niceChartScale(-3.0, 6.0)
        assertEquals(listOf(-2.0, 0.0, 2.0, 4.0, 6.0), axis.tickValues)
        assertEquals(listOf(80f, 60f, 40f, 20f, 0f), axis.ticks(90f, invert = true).map { it.position })
        assertTrue(niceChartScale(-Double.MAX_VALUE, Double.MAX_VALUE).fraction(0.0).isFinite())
        assertTrue(niceChartScale(1e-310, 3e-310).fraction(2e-310).isFinite())
        assertEquals("99,999.125", formatChartValue(99_999.125))
        assertEquals("-123.4K", formatChartValue(-123_499.0))
        assertEquals("1.2M", formatChartValue(1_299_999.0))
        assertEquals("12.3%", formatChartValue(0.1225, ChartFormat.percent))
    }
}
