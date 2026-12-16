package com.openui.intelligentui.drawing

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.graphics.vector.PathNode
import androidx.compose.ui.graphics.vector.PathParser
import com.openui.intelligentui.drawing.model.*
import kotlin.random.Random
import kotlin.test.*

@RunWith(RobolectricTestRunner::class)
class SvgAttributeTest {
    @Test
    fun completePathsReachCompose() {
        val paths = listOf(
            "M0 0", "M 10 10 L 20 20", "M10,10l5,5h3v-2z", "M0 0 C 1 2 3 4 5 6 S 7 8 9 10",
            "M0 0 Q 1 2 3 4 T 5 6", "M2 2 A 18 18 0 0 1 24 24", "M 0 0 A 1 1 0 01 240 98",
            "M1e2 2E-1 l.5.5", "M0 0 L 1 1 Z", "M 0 0 L 10 10 L 20 0 Z M 5 5 L 6 6",
            "M+1-2", "m1e+1-2", "M 0,0, L 10,10,", "M1e1 0L2e1-1e1", "M 0 0 A 10 10 0 0110 10",
            "M 20 20 h 40 v 40 h -40 z", "M 100 40 A 20 20 0 1 1 140 40 A 20 20 0 1 1 100 40 Z",
            "M180 20 C 180 20 220 20 220 20 S 220 60 220 60 L 180 60 Z",
        )
        for (d in paths) {
            val nodes = PathParser().parsePathString(assertNotNull(parseSvgPathData(d), d)).toNodes()
            assertTrue(nodes.firstOrNull() is PathNode.MoveTo || nodes.firstOrNull() is PathNode.RelativeMoveTo, d)
        }
        assertEquals(
            PathNode.ArcTo(1f, 1f, 0f, false, true, 240f, 98f),
            PathParser().parsePathString(assertNotNull(parseSvgPathData(paths[6]))).toNodes().last(),
        )
    }

    @Test
    fun arcRadiiAndImplicitMoveSegmentsFollowSvg() {
        val d = assertNotNull(parseSvgPathData("M0 0 1 2 a0 5 0 0 1 4 3 -5 -6 0 0 1 3 4"))
        val nodes = PathParser().parsePathString(d).toNodes()
        assertEquals(
            listOf(
                PathNode.MoveTo(0f, 0f),
                PathNode.LineTo(1f, 2f),
                PathNode.RelativeLineTo(4f, 3f),
                PathNode.RelativeArcTo(5f, 6f, 0f, false, true, 3f, 4f),
            ),
            nodes,
        )
    }

    @Test
    fun malformedAndCutOffPathsAreDropped() {
        val paths = listOf(
            "", "   ", "z", "L 10 10 L 20 20", "M 0 0 X 5 5", "M0 0 L 1 1;", "url(#a)",
            "M 0 0 L 1 1 <script>", "M", "M 10", "M 10 10 L 20", "M2 2 A 18 18 0 0 1 24",
            "M 0 0 C 1 2 3 4 5", "M 0 0 Z 1", "M 0 0 L 1 1.", "M 0 0 L 1 1e",
            "M 0 0 L 1 -", "M 0 0 L 1 +", "M 0 0 A 1 1 0 2 1 4 4", "M 0 0 L ..",
            "M 0 0 L 1 1 L", "M 1. 2.", "M 1. 2.5", "M 0 0 L 5. 5", "M0 0 L5 5em 9 9",
            "M 0 0 L 5 5e Z", "M 0 0 Z 4 L 50 50", "M 0 0 L\u00a09 9",
            "M 0 0 L 10,,10", ",M0 0 L10 10", "M,0 0 L 5 5", "M 0 0 L,5 5", "M0 0 L1e300 0",
            "M 20 20 L 220 20 L 220 140 L 2", "M 20 20 L 220 20 L 220 140 L",
        )
        paths.forEach { assertNull(parseSvgPathData(it), it) }
        val atCap = "M0 0".padEnd(SvgLimits.MAX_PATH_LENGTH)
        assertEquals("M 0 0", parseSvgPathData(atCap))
        assertNull(parseSvgPathData(atCap + " "))
        assertNull(parseSvgPathData(null))
    }

    @Test
    fun pointsReadCompletePairsThroughTheFirstError() {
        val zero = SvgPoint(0.0, 0.0)
        val cases = mapOf(
            "0,0 10,5 20,0" to listOf(zero, SvgPoint(10.0, 5.0), SvgPoint(20.0, 0.0)),
            "1 2 3" to listOf(SvgPoint(1.0, 2.0)),
            "1e1,-2 .5.5" to listOf(SvgPoint(10.0, -2.0), SvgPoint(0.5, 0.5)),
            "1 2 3 4 - 5 6" to listOf(SvgPoint(1.0, 2.0), SvgPoint(3.0, 4.0)),
            "0,0,,10,10" to listOf(zero),
            "0,0, 1,1," to listOf(zero, SvgPoint(1.0, 1.0)),
            "0,0 5.,5 10,10" to listOf(zero),
            "0 0 10 10e 20 20" to listOf(zero),
            "0 0 1e+1 2E-1" to listOf(zero, SvgPoint(10.0, 0.2)),
            "0 0 10 10e" to listOf(zero, SvgPoint(10.0, 10.0)),
        )
        cases.forEach { (input, points) -> assertEquals(points, parseSvgPoints(input), input) }
        listOf("", ",0 0 1 1", "0,0 a,b", "M 0 0", "1;2", "url(x)", "1 2\u0000")
            .forEach { assertEquals(emptyList(), parseSvgPoints(it), it) }
        val atCap = "0 0 ".repeat(SvgLimits.MAX_POINTS).trimEnd()
        assertEquals(SvgLimits.MAX_POINTS, parseSvgPoints(atCap).size)
        assertTrue(parseSvgPoints(atCap + " ").isEmpty())
    }

    @Test
    fun opacityRequiresFiniteNumbersAndClamps() {
        assertEquals(3.5, svgFinite(3.5))
        listOf(null, Double.POSITIVE_INFINITY, Double.NaN).forEach {
            assertNull(svgFinite(it))
            assertNull(parseSvgOpacity(it))
        }
        assertEquals(1.0, parseSvgOpacity(2.0))
        assertEquals(0.0, parseSvgOpacity(-1.0))
        assertEquals(0.25, parseSvgOpacity(0.25))
    }

    @Test
    fun transformsComposeInSvgOrder() {
        fun check(value: String, x: Double, y: Double, expectedX: Double, expectedY: Double) {
            val point = assertNotNull(parseSvgTransform(value), value).map(SvgPoint(x, y))
            assertEquals(expectedX, point.x, 1e-9, value)
            assertEquals(expectedY, point.y, 1e-9, value)
        }
        check("translate(10)", 0.0, 0.0, 10.0, 0.0)
        check("translate(10 5)", 0.0, 0.0, 10.0, 5.0)
        check(" translate( 10 , 5 ) ", 0.0, 0.0, 10.0, 5.0)
        check("scale(2)", 1.0, 1.0, 2.0, 2.0)
        check("scale(2,3)", 1.0, 1.0, 2.0, 3.0)
        check("rotate(90)", 1.0, 0.0, 0.0, 1.0)
        check("rotate(90 50 50)", 60.0, 50.0, 50.0, 60.0)
        check("skewX(45)", 0.0, 1.0, 1.0, 1.0)
        check("skewY(45)", 1.0, 0.0, 1.0, 1.0)
        check("matrix(1 0 0 1 7 8)", 0.0, 0.0, 7.0, 8.0)
        check("translate(10 0) scale(2)", 1.0, 0.0, 12.0, 0.0)
        check("scale(2)translate(10 0)", 1.0, 0.0, 22.0, 0.0)
        check("translate(1e1 -.5)", 0.0, 0.0, 10.0, -0.5)
        check("\u00a0translate(3 4)\u00a0", 0.0, 0.0, 3.0, 4.0)
        check("translate(5.0)", 0.0, 0.0, 5.0, 0.0)
        assertContentEquals(
            doubleArrayOf(1.0, 2.0, 3.0, 4.0, 5.0, 6.0),
            assertNotNull(parseSvgTransform("matrix(1 2 3 4 5 6)")).toSvgValues(),
        )
    }

    @Test
    fun badTransformsAreDropped() {
        listOf(
            "rotate( 90 80)", "translate()", "translate(1 2 3)", "scale(1 2 3)", "skewX(1 2)",
            "matrix(1 2 3 4 5)", "perspective(5)", "Rotate(30)", "translate3d(1 2 3)", "rotate(30);",
            "rotate(30), scale(2)", "rotate (30)", "rotate(30) x", "url(#a)", "", "   ",
            "rotate(Infinity)", "rotate(NaN)", "rotate(1e400)", "translate(0x10)", "rotate(30,)",
            "translate(1,,2)", "rotate(\u00a030)", "rotate(calc(30))", "translate(5.)", "translate(5e)",
            "translate(10-5)", "translate(1.5.5)", "translate(1 2-3)", "scale(.5.5)",
            "scale(1e300) scale(1e300)",
        ).forEach { assertNull(parseSvgTransform(it), it) }
        val atCap = "translate(1)".padEnd(SvgLimits.MAX_TRANSFORM_LENGTH)
        assertNotNull(parseSvgTransform(atCap))
        assertNull(parseSvgTransform(atCap + " "))
    }

    @Test
    fun viewBoxesDistinguishFallbackIgnoredAndDisabled() {
        assertEquals(SvgViewBox(SvgBox(0.0, 0.0, 240.0, 160.0), 240.0), parseSvgViewBox(" 0, 0 240 160 "))
        assertEquals(SvgBox(-10.0, -10.0, 20.0, 20.0), parseSvgViewBox("-10 -10 20 20").box)
        assertEquals(SvgBox(0.0, 0.0, 0.0, 10.0), parseSvgViewBox("0 0 0 10").box)
        assertNull(parseSvgViewBox("0 0 0 10").fit(20.0, 20.0))
        listOf("", "0 0 240", "0 0 240 160 5", "0 0 1e2 100", "a b c d", "0;0;1;1", "0,,0,1,1")
            .forEach { assertEquals(SvgViewBox.Hundred, parseSvgViewBox(it), it) }
        val ignored = mapOf(
            "0 0 -240 160" to -240.0, "0 0 1-2 100" to null, "0 0 1.2.3 100" to null,
            "0\u00a00 240 160" to 240.0, "0 0 100. 100" to 100.0,
        )
        ignored.forEach { (input, natural) ->
            assertEquals(SvgViewBox(null, natural), parseSvgViewBox(input), input)
            assertEquals(SvgFit(1.0, 0.0, 0.0), parseSvgViewBox(input).fit(100.0, 50.0))
        }
        val atCap = "0 0 240 160".padEnd(SvgLimits.MAX_VIEW_BOX_LENGTH)
        assertEquals(360.0, parseSvgViewBox(atCap).defaultMaxWidth)
        assertEquals(SvgViewBox.Hundred, parseSvgViewBox(atCap + " "))
    }

    @Test
    fun mutatedAttributesStayBounded() {
        val random = Random(0x5167)
        val alphabet = "MmLlHhVvCcSsQqTtAaZz0123456789 ,.eE+-()\u00a0\tx;#rotatescl"
        val seeds = listOf("M 0 0 L 10 10 Z", "M2 2 A 18 18 0 0 1 24 24", "rotate(30 50 50)", "0 0 240 160", "0,0 10,5 20,0")
        repeat(4_000) { round ->
            val text = StringBuilder(seeds[round % seeds.size])
            repeat(random.nextInt(8)) {
                val index = random.nextInt(text.length + 1)
                if (index < text.length && random.nextInt(3) == 0) text.deleteCharAt(index)
                else text.insert(index, alphabet.random(random))
            }
            val value = text.toString()
            parseSvgPathData(value)?.let { PathParser().parsePathString(it).toNodes() }
            assertTrue(parseSvgPoints(value).size <= SvgLimits.MAX_POINTS)
            parseSvgTransform(value)?.let { assertTrue(it.toSvgValues().all(Double::isFinite)) }
            parseSvgViewBox(value).fit(100.0, 60.0)
        }
    }
}
