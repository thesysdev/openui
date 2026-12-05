package com.openui.intelligentui.drawing

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.compose.OpenUILibrary
import com.openui.intelligentui.IntelligentUI
import com.openui.intelligentui.Render
import com.openui.intelligentui.Screen
import com.openui.intelligentui.screen
import androidx.compose.ui.graphics.PixelMap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toPixelMap
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class DrawingCanvasViewTest {
    @Test
    fun drawingGroupMatchesUpstreamOrder() {
        fun group(json: String): OpenUIObject {
            val spec = OpenUIValue.fromJson(json) as OpenUIObject
            val groups = spec["componentGroups"] as OpenUIArray
            return groups.items.filterIsInstance<OpenUIObject>().single { it["name"] == OpenUIValue.of("Drawing") }
        }
        val expected = checkNotNull(javaClass.getResource("/fixtures/expected-spec.json")).readText()
        assertEquals(group(expected), group(OpenUILibrary.IntelligentUI.specJson))
    }

    @Test
    fun drawsAllTypedChildrenOnOneAccessibleCanvas() = screen(240, 160) {
        show("""
            root = Col([Svg([
                Circle(30, 30, 20, "#ff0000"),
                Ellipse(90, 30, 25, 15, "#00ff00"),
                Rect(130, 10, 40, 40, "#0000ff", null, null, null, 6),
                Line(190, 10, 230, 50, "#ff00ff", 8),
                Path("M 10 80 L 50 80 L 50 120 Z", "#00ffff"),
                Polyline("70,100 110,100", null, "#808000", 8),
                Polygon("130,80 170,80 170,120 130,120", "#800080"),
                SvgText("WWW", 190, 110, 20, "#008000"),
                G([Rect(0, 0, 20, 20, "#ff8000")], "translate(10 130)")
            ], "0 0 240 160", "  Every shape  ")], 0)
        """.trimIndent())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
        val image = nodes().single { description(it) == "Every shape" }
        assertEquals(Role.Image, prop(image, SemanticsProperties.Role))
        assertEquals(320f, image.boundsInRoot.height)
        pixels {
            assertPixel(30, 30, 0xffff0000)
            assertPixel(90, 30, 0xff00ff00)
            assertPixel(150, 30, 0xff0000ff)
            assertPixel(210, 30, 0xffff00ff)
            assertPixel(42, 88, 0xff00ffff)
            assertPixel(90, 100, 0xff808000)
            assertPixel(150, 100, 0xff800080)
            assertPixel(20, 140, 0xffff8000)
            assertTrue((194..224).any { x -> (93..109).any { y -> this[x * 2, y * 2].toArgb() == 0xff008000.toInt() } })
            assertPixel(210, 113, 0)
        }
    }

    @Test
    fun centersAspectFitAndCompositesGroupBeforeApplyingOpacity() = screen(240, 100) {
        show("""
            root = Col([Svg([
                G([Rect(0, 0, 40, 40, "#0000ff"), Rect(20, 0, 40, 40, "#0000ff")], "translate(10 10)", 0.5),
                Path("M 10 10 L 80 80 L 30", "#ff0000")
            ], "0 0 100 100", "Fitted", 200, 100)], 0)
        """.trimIndent())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
        pixels {
            val blue = this[90 * 2, 30 * 2].toArgb()
            assertEquals(255, blue and 255)
            assertTrue(blue ushr 24 in 127..128)
            assertEquals(blue, this[110 * 2, 30 * 2].toArgb())
            assertPixel(75, 30, 0)
            assertPixel(130, 60, 0)
        }
    }

    @Test
    fun standaloneShapesHaveTheirOwnGridAndTypedChildrenUpdate() = screen(240, 260) {
        fun program(x: Int) = """
            root = Col([Circle(50, 50, 25, "#ff0000"), Svg([dot], "0 0 240 100")], 0)
            dot = Circle(${'$'}x + $x, 30, 15, "#0000ff")
            ${'$'}x = 0
        """.trimIndent()
        show(program(30))
        pixels {
            assertPixel(120, 80, 0xffff0000)
            assertPixel(30, 190, 0xff0000ff)
        }
        show(program(130))
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
        pixels {
            assertPixel(30, 190, 0)
            assertPixel(130, 190, 0xff0000ff)
        }
    }

    @Test
    fun rendersDrawingGalleryFixtures() {
        Screen(width = 360, height = 500).use {
            for (name in listOf("Svg-1", "Svg-2", "G-1", "Circle-1", "Ellipse-1", "Rect-1",
                "Line-1", "Path-1", "Polyline-1", "Polygon-1", "SvgText-1")) {
                it.show(Render.example(name))
                assertTrue(it.lastErrors.isEmpty(), "$name: ${it.lastErrors}")
                assertTrue(it.nodes().any { n -> it.prop(n, SemanticsProperties.Role) == Role.Image }, name)
            }
        }
    }

    private fun Screen.pixels(check: PixelMap.() -> Unit) {
        scene.frame().toPixelMap().check()
    }

    private fun PixelMap.assertPixel(x: Int, y: Int, argb: Long) {
        assertEquals(argb.toInt(), this[x * 2, y * 2].toArgb(), "pixel at ($x, $y)")
    }
}
