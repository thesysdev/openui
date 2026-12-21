package com.openui.intelligentui.drawing

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.intelligentui.drawing.model.*
import kotlin.test.*

@RunWith(RobolectricTestRunner::class)
class SvgSceneTest {
    @Test
    fun everyShapeKeepsItsGeometryAndPaintOrder() {
        fun fill(color: String) = SvgPaintProps(fill = color)
        val group = SvgShapes.group(listOf(SvgShapes.rect(0.0, 0.0, 20.0, 20.0, paint = fill("#ff8000"))), "translate(10 130)")
        val scene = SvgScene.parse("0 0 240 160", listOf(
            SvgShapes.circle(30.0, 30.0, 20.0, fill("#ff0000")),
            SvgShapes.ellipse(90.0, 30.0, 25.0, 15.0, fill("#00ff00")),
            SvgShapes.rect(130.0, 10.0, 40.0, 40.0, 6.0, fill("#0000ff")),
            SvgShapes.line(190.0, 10.0, 230.0, 50.0, "#ff00ff", 8.0),
            SvgShapes.path("M 10 80 L 50 80 L 50 120 Z", fill("#00ffff")),
            SvgShapes.polyline("70,100 110,100", SvgPaintProps(stroke = "#808000", strokeWidth = 8.0)),
            SvgShapes.polygon("130,80 170,80 170,120 130,120", fill("#800080")),
            SvgShapes.text("WWW", 190.0, 110.0, 24.0, "#008000"),
            group,
        ))
        val shapes = scene.shapes
        assertEquals(9, shapes.size)
        assertEquals(SvgShape.Circle(30.0, 30.0, 20.0, SvgPaint("#ff0000", null, 1.0, 1.0)), shapes[0])
        assertEquals(25.0, assertIs<SvgShape.Ellipse>(shapes[1]).rx)
        assertEquals(15.0, assertIs<SvgShape.Ellipse>(shapes[1]).ry)
        assertEquals(6.0, assertIs<SvgShape.Rect>(shapes[2]).ry)
        assertEquals(SvgPoint(230.0, 50.0), assertIs<SvgShape.Line>(shapes[3]).end)
        assertEquals("M 10 80 L 50 80 L 50 120 Z", assertIs<SvgShape.Path>(shapes[4]).d)
        assertEquals(listOf(SvgPoint(70.0, 100.0), SvgPoint(110.0, 100.0)), assertIs<SvgShape.Polyline>(shapes[5]).points)
        assertEquals(4, assertIs<SvgShape.Polygon>(shapes[6]).points.size)
        assertEquals(110.0, assertIs<SvgShape.Text>(shapes[7]).y)
        assertEquals(SvgPoint(20.0, 140.0), assertNotNull(assertIs<SvgShape.Group>(shapes[8]).transform).map(SvgPoint(10.0, 10.0)))
    }

    @Test
    fun shapePaintDefaultsAndRefusedPaint() {
        val current = SvgPaint.CURRENT_COLOR
        val filled = SvgPaint(current, null, 1.0, 1.0)
        val stroked = SvgPaint(null, current, 2.0, 1.0)
        fun circle(props: SvgPaintProps = SvgPaintProps()) = assertNotNull(SvgShapes.circle(5.0, 5.0, 5.0, props)).paint
        fun line(stroke: String? = null, width: Double? = null) = SvgShapes.line(0.0, 0.0, 5.0, 5.0, stroke, width).paint
        assertEquals(filled, circle())
        assertEquals(filled, SvgShapes.ellipse(5.0, 5.0, 5.0, 3.0)?.paint)
        assertEquals(filled, SvgShapes.rect(0.0, 0.0, 5.0, 5.0)?.paint)
        assertEquals(filled, SvgShapes.polygon("0,0 5,0 5,5")?.paint)
        assertEquals(SvgPaint(null, "ink", 1.0, 1.0), circle(SvgPaintProps(stroke = "ink")))
        assertEquals(SvgPaint("info", "ink", 3.0, 0.5), circle(SvgPaintProps("info", "ink", 3.0, 0.5)))
        assertEquals(SvgPaint("ink", null, 1.0, 1.0), SvgShapes.path("M0 0 L5 5", SvgPaintProps("ink"))?.paint)
        assertEquals(stroked, line())
        assertEquals(stroked, SvgShapes.polyline("0,0 5,5")?.paint)
        assertEquals(stroked, SvgShapes.path("M0 0 L5 5")?.paint)
        assertEquals(SvgPaint(null, "danger", 4.0, 1.0), line("danger", 4.0))
        assertEquals(stroked.copy(strokeWidth = 1.0), line(width = -3.0))
        assertEquals(stroked.copy(strokeWidth = 0.0), line(width = 0.0))
        assertEquals(stroked.copy(fill = "info"), SvgShapes.polyline("0,0 5,5", SvgPaintProps("info"))?.paint)
        assertEquals(filled.copy(fill = null), circle(SvgPaintProps("url(#a)")))
        assertEquals(filled.copy(fill = null), circle(SvgPaintProps("toString")))
        assertEquals(SvgPaint(null, "red", 1.0, 1.0), circle(SvgPaintProps("var(--x)", "red")))
        assertEquals(SvgPaint(null, null, 2.0, 1.0), line("attr(x)"))
        assertEquals(SvgPaint("#ff0000", null, 1.0, 1.0), circle(SvgPaintProps("#ff0000", "expression(1)")))
        assertEquals(SvgPaint(null, "#ff0000", 4.0, 1.0), circle(SvgPaintProps("none", "#ff0000", 4.0)))
        assertEquals(SvgPaint(null, "ink", 1.0, 1.0), circle(SvgPaintProps(" NONE ", "ink")))
        assertEquals(SvgPaint(null, null, 2.0, 1.0), line("None"))
        assertEquals(" #abc ", circle(SvgPaintProps(" #abc ")).fill)
        assertEquals(SvgPaint(null, null, 1.0, 1.0), SvgShapes.path("M0 0", SvgPaintProps("none"))?.paint)
    }

    @Test
    fun textNormalizesWhitespaceAndResolvesAnchorWeightAndSize() {
        val a = SvgShapes.text("A  b\n c", 10.0, 20.0)
        val b = SvgShapes.text("B", 1.0, 2.0, 18.0, "info", "middle", "semibold")
        val c = SvgShapes.text("C", 0.0, 0.0, -4.0, anchor = "end", weight = "medium")
        val d = SvgShapes.text("D", 0.0, 0.0, 12.0, "url(x)")
        val e = SvgShapes.text("E", Double.NaN, 0.0, fill = "none")
        val current = SvgPaint(SvgPaint.CURRENT_COLOR, null, 1.0, 1.0)
        assertEquals(SvgShape.Text("A b c", 10.0, 20.0, 12.0, 440, SvgTextAnchor.Start, current), a)
        assertEquals(SvgShape.Text("B", 1.0, 2.0, 18.0, 640, SvgTextAnchor.Middle, current.copy(fill = "info")), b)
        assertEquals(SvgShape.Text("C", 0.0, 0.0, 12.0, 560, SvgTextAnchor.End, current), c)
        assertEquals(a.copy(text = "D", x = 0.0, y = 0.0), d)
        assertEquals(d.copy(text = "E", paint = current.copy(fill = null)), e)
        assertEquals(listOf(0.0, 0.5, 1.0), listOf(a, b, c).map { it.anchor.advanceFraction })
        assertEquals(SvgLimits.MAX_FONT_SIZE, SvgShapes.text("Huge", 0.0, 0.0, 1e300).size)
    }

    @Test
    fun fitScalesAndCentersAndSupportsStandaloneAndOffsetGrids() {
        assertEquals(SvgFit(10.0, 0.0, 0.0), parseSvgViewBox("0 0 24 16").fit(240.0, 160.0))
        assertEquals(SvgFit(0.5, 25.0, 0.0), parseSvgViewBox("0 0 100 100").fit(100.0, 50.0))
        assertEquals(SvgFit(2.0, 20.0, 30.0), parseSvgViewBox("-10 -5 20 10").fit(40.0, 60.0))
        val standalone = SvgScene.standalone(SvgShapes.circle(50.0, 50.0, 25.0))
        assertEquals(SvgFit(1.6, 0.0, 0.0), standalone.viewBox.fit(SvgScene.STANDALONE_WIDTH, 160.0))
        assertEquals(280.0, parseSvgViewBox("0 0 100 50").defaultMaxWidth)
        assertEquals(0.5, parseSvgViewBox("0 0 100 50").heightRatio)
        assertNull(parseSvgViewBox("0 0 -5 5").heightRatio)
        assertNotNull(parseSvgViewBox("0 0 0.0000001 0.0000001").fit(240.0, 240.0))
    }

    @Test
    fun groupsAndShapesKeepTheirOwnOpacity() {
        val circle = SvgShapes.circle(1.0, 1.0, 1.0, SvgPaintProps("ink", "ink", opacity = 0.5))
        val rect = SvgShapes.rect(0.0, 0.0, 1.0, 1.0)
        val kept = SvgShapes.group(listOf(circle, rect), "translate(5 6)", 3.0)
        assertEquals(SvgAffine(e = 5.0, f = 6.0), kept.transform)
        assertEquals(1.0, kept.opacity)
        assertEquals(2, kept.shapes.size)
        val dropped = SvgShapes.group(listOf(circle), "rotate(30 50)", -1.0)
        assertNull(dropped.transform)
        assertEquals(0.0, dropped.opacity)
        val half = SvgShapes.group(listOf(circle, rect), "translate(0x10)", 0.5)
        assertEquals(0.5, half.opacity)
        assertNull(half.transform)
        assertEquals(0.5, half.shapes.first().paint.opacity)
        assertEquals(1.0, half.shapes.last().paint.opacity)
    }

    @Test
    fun geometryHandlesZeroNegativeAndNonfiniteProps() {
        assertNull(SvgShapes.circle(0.0, 0.0, 0.0))
        assertNull(SvgShapes.circle(0.0, 0.0, -3.0))
        assertNull(SvgShapes.ellipse(0.0, 0.0, 5.0, Double.POSITIVE_INFINITY))
        assertNull(SvgShapes.rect(0.0, 0.0, -5.0, 5.0))
        assertNull(SvgShapes.polygon("20,80 60,80 60,120 a"))
        val square = assertNotNull(SvgShapes.rect(Double.NaN, 80.0, 40.0, 40.0, -5.0))
        assertEquals(0.0, square.x)
        assertEquals(0.0, square.rx)
        assertEquals(0.0, square.ry)
        val rounded = assertNotNull(SvgShapes.rect(-50.0, 0.0, 20.0, 10.0, 30.0))
        assertEquals(-50.0, rounded.x)
        assertEquals(10.0, rounded.rx)
        assertEquals(5.0, rounded.ry)
    }

    @Test
    fun sceneSnapshotsListsAndBoundsTheCombinedShapeCount() {
        val leaf = SvgShapes.line(0.0, 0.0, 1.0, 1.0)
        val source = MutableList(SvgLimits.MAX_SHAPES) { leaf }
        val group = SvgShapes.group(source)
        val top = mutableListOf(leaf, group, leaf)
        val scene = SvgScene.parse(null, top)
        source.clear()
        top.clear()
        assertEquals(SvgLimits.MAX_SHAPES - 1, group.shapes.size)
        assertEquals(2, scene.shapes.size)
        val capped = assertIs<SvgShape.Group>(scene.shapes.last())
        assertEquals(SvgLimits.MAX_SHAPES - 2, capped.shapes.size)
        assertFailsWith<UnsupportedOperationException> { (scene.shapes as MutableList).clear() }
        assertFailsWith<UnsupportedOperationException> { (capped.shapes as MutableList).clear() }
    }
}
