package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Reading a raw CSS colour as a browser paints it, checked against conversions known independently of
 * this code (sRGB red in each space, CSS Color 4's keyword table). Ported from the Swift port's CSSColorTests.
 */
@RunWith(RobolectricTestRunner::class)
class CssColorTest {
    private fun rgb(css: String): Rgba? = (CssPaint.parse(css) as? CssPaint.Solid)?.color

    private fun close(a: Rgba, b: Rgba, tolerance: Double) =
        abs(a.r - b.r) <= tolerance && abs(a.g - b.g) <= tolerance && abs(a.b - b.b) <= tolerance && abs(a.a - b.a) <= tolerance

    private fun expectColor(css: String, r: Double, g: Double, b: Double, a: Double = 1.0, within: Double = 1e-9) {
        val c = rgb(css) ?: fail("$css was not read")
        assertTrue(close(c, Rgba(r, g, b, a), within), "$css gave $c")
    }

    private fun expectNone(vararg values: String) {
        for (v in values) assertNull(CssPaint.parse(v), v)
    }

    @Test
    fun hexInEachLength() {
        expectColor("#0285ff", 2 / 255.0, 133 / 255.0, 1.0)
        expectColor("#FFF", 1.0, 1.0, 1.0)
        expectColor("#f008", 1.0, 0.0, 0.0, 0x88 / 255.0)
        expectColor("#0285ff80", 2 / 255.0, 133 / 255.0, 1.0, 128 / 255.0)
        expectNone("#", "#ff", "#fffff", "#ggg", "#0285ff8", "#0285ff800")
    }

    @Test
    fun namedColoursTransparentAndCurrentColor() {
        expectColor("red", 1.0, 0.0, 0.0)
        expectColor("RebeccaPurple", 0x66 / 255.0, 0x33 / 255.0, 0x99 / 255.0)
        expectColor("grey", 128 / 255.0, 128 / 255.0, 128 / 255.0)
        expectColor("transparent", 0.0, 0.0, 0.0, 0.0)
        assertEquals(CssPaint.CurrentColor, CssPaint.parse("currentColor"))
        assertEquals(CssPaint.CurrentColor, CssPaint.parse("CURRENTCOLOR"))
        expectNone("ink", "banana", "red blue", "red !important", "")
    }

    @Test
    fun rgbAndHslInBothSyntaxes() {
        expectColor("rgb(255, 0, 0)", 1.0, 0.0, 0.0)
        expectColor("rgba(255,0,0,0.5)", 1.0, 0.0, 0.0, 0.5)
        expectColor("rgb(100% 0% 0% / 50%)", 1.0, 0.0, 0.0, 0.5)
        expectColor("rgb(300 -5 none)", 1.0, 0.0, 0.0)
        expectColor("RGB(0 127.5 255)", 0.0, 0.5, 1.0)
        expectColor("hsl(120 100% 50%)", 0.0, 1.0, 0.0)
        expectColor("hsl(120deg, 100%, 25%)", 0.0, 0.5, 0.0)
        expectColor("hsla(0.5turn 100% 50% / 0.25)", 0.0, 1.0, 1.0, 0.25)
        expectColor("hsl(-120 100 50)", 0.0, 0.0, 1.0)
        expectColor("hwb(0 0% 0%)", 1.0, 0.0, 0.0)
        expectColor("hwb(0 60% 60%)", 0.5, 0.5, 0.5)
        expectNone(
            "rgb(1, 2)", "rgb(1, 2 3)", "rgb(1, 50%, 3)", "rgb(none, 0, 0)", "rgb(1 2 3 4)",
            "rgb(1 2 3 /)", "hsl(120, 100, 50)", "hwb(0, 0%, 0%)", "rgb(1 2 3))", "rgb(1deg 2 3)",
        )
    }

    @Test
    fun labSpacesAgreeOnRed() {
        // sRGB red, as CSS Color 4's own conversions give it.
        expectColor("oklch(0.627955 0.257683 29.2339)", 1.0, 0.0, 0.0, within = 1e-4)
        expectColor("oklab(0.627955 0.224863 0.125846)", 1.0, 0.0, 0.0, within = 1e-4)
        expectColor("oklch(62.7955% 64.42% 29.2339deg)", 1.0, 0.0, 0.0, within = 1e-3)
        expectColor("lab(54.2917 80.8125 69.8851)", 1.0, 0.0, 0.0, within = 1e-3)
        expectColor("lch(54.2917 106.839 40.8526)", 1.0, 0.0, 0.0, within = 1e-3)
        expectColor("oklch(1 0 0)", 1.0, 1.0, 1.0, within = 1e-6)
        expectColor("oklch(0 0 0 / 0.05)", 0.0, 0.0, 0.0, 0.05)
        expectColor("lab(100 0 0)", 1.0, 1.0, 1.0, within = 1e-4)
    }

    @Test
    fun theThemesGreysAreTheirLightnessCubedAndEncoded() {
        // An achromatic oklch(L 0 h) is linear L³ in every channel: worked out apart from the matrices.
        val canvas = 0.9920934433000063f
        val ink = 0.011791735160000002f
        val light = IntelligentTheme.Light.colors
        assertEquals(canvas, light.canvas.red, 1e-3f)
        assertEquals(canvas, light.canvas.blue, 1e-3f)
        assertEquals(ink, light.ink.green, 1e-3f)
    }

    @Test
    fun colorMix() {
        expectColor("color-mix(in srgb, red 40%, blue)", 0.4, 0.0, 0.6)
        expectColor("color-mix(in srgb, red, blue)", 0.5, 0.0, 0.5)
        expectColor("color-mix(in srgb, 30% red, blue)", 0.3, 0.0, 0.7)
        expectColor("color-mix(in srgb, red 20%, blue 20%)", 0.5, 0.0, 0.5, 0.4)
        expectColor("color-mix(in srgb, red 60%, transparent)", 1.0, 0.0, 0.0, 0.6)
        expectColor("color-mix(in srgb-linear, black, white)", 0.7353569830524495, 0.7353569830524495, 0.7353569830524495)
        // Upstream's own: ink washes and the ink hover.
        val ink = Rgba.oklch(0.097, 0.0, 0.0)
        assertTrue(close(rgb("color-mix(in srgb, oklch(0.097 0 0 / 1) 4%, transparent)")!!, ink.withAlphaScaled(0.04), 1e-9))
        val hover = rgb("color-mix(in oklch, oklch(0.097 0 0 / 1) 82%, oklch(0.994 0 89.876 / 1))")!!
        assertTrue(close(hover, Rgba.oklch(0.82 * 0.097 + 0.18 * 0.994, 0.0, 0.0), 1e-6))
        // Hue goes the shorter way unless told otherwise.
        assertTrue(close(rgb("color-mix(in oklch, oklch(0.7 0.1 350), oklch(0.7 0.1 30))")!!, Rgba.oklch(0.7, 0.1, 10.0), 1e-6))
        assertTrue(close(rgb("color-mix(in oklch longer hue, oklch(0.7 0.1 350), oklch(0.7 0.1 30))")!!, Rgba.oklch(0.7, 0.1, 190.0), 1e-6))
        expectNone(
            "color-mix(in srgb, red)", "color-mix(in hsl, red, blue)", "color-mix(srgb, red, blue)",
            "color-mix(in srgb, red 0%, blue 0%)", "color-mix(in srgb, red 120%, blue)",
            "color-mix(in srgb, currentColor, blue)", "color-mix(in srgb longer hue, red, blue)",
        )
    }

    @Test
    fun whatABrowserKnowsButThisReaderDoesNotIsNoColour() {
        expectNone("color(srgb 1 0 0)", "rgb(from red r g b)", "Canvas", "light-dark(red, blue)", "rgb(calc(255) 0 0)", "linear-gradient(red, blue)")
    }

    @Test
    fun anyTextEndsWithoutFailing() {
        val deep = "color-mix(in srgb, ".repeat(10_000) + "red, blue" + ")".repeat(10_000)
        assertNull(CssPaint.parse(deep))
        // Within the limit, nesting works.
        val nested = "color-mix(in srgb, red, ".repeat(8) + "red" + ")".repeat(8)
        expectColor(nested, 1.0, 0.0, 0.0)
        for (odd in listOf("(", ")", "rgb(", "#", "-", "--", "1e", "+.", "\u0000", "rgb(1e999 0 0)", "😀", "﻿red")) CssPaint.parse(odd)
        // A channel that overflows a conversion is no colour, never NaN; a hue that overflows its unit reads as 0 degrees.
        expectColor("oklch(0.5 0.1 1e308turn)", 0.5658744664454036, 0.2854684901892496, 0.3796666876061322)
        expectNone("lab(50 1e308 0)", "lch(50 1e308 1e308)", "oklab(0.5 1e308 0)")
        // CSS closes an open function at the end of the value.
        expectColor("rgb(255 0 0", 1.0, 0.0, 0.0)
    }

    @Test
    fun everyColourOfTheThemeFixtureReads() {
        for (mode in listOf("light", "dark")) {
            for ((name, css) in ThemeFixture.mode(mode)) {
                if (name in setOf("font", "mono", "shadow", "shadowSm") || css.endsWith("px")) continue
                assertTrue(CssPaint.parse(css) is CssPaint.Solid, "$mode $name: $css")
            }
        }
    }
}
