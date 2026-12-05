package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Color, Length, Radius and spacing against upstream's own helpers: the fixture's `cases` are upstream's
 * fg, bg, size, radius and space (shared/props.ts) run on edge inputs (every token, every character its
 * CSS guard refuses, JavaScript's whitespace, each unit, the near misses). Each input first takes the
 * prop's Kotlin type as the runtime decodes it (a string, a number, or a number or boolean as its text
 * for a string type; anything else no value), then goes through the rule.
 */
@RunWith(RobolectricTestRunner::class)
class ValueRulesTest {
    private class Case(val input: OpenUIValue, val output: String?)

    private fun cases(helper: String): List<Case> {
        val all = ThemeFixture.root["cases"] as OpenUIObject
        return (all[helper] as OpenUIArray).items.map { c ->
            c as OpenUIObject
            Case(c["input"]!!, c["output"]!!.stringOrNull())
        }
    }

    /** What upstream's fg or bg gave, in this library's terms. */
    private fun expectedColor(output: String?): ColorValue? {
        output ?: return null
        val name = ThemeFixture.tokenText.entries.firstOrNull { it.value == output }?.key ?: return ColorValue.Css(output)
        return ColorValue.Token(ColorToken.valueOf(name))
    }

    /** What upstream's size gave (`12px`, `50%`, `auto`). */
    private fun expectedLength(output: String?): CssLength? {
        output ?: return null
        if (output == "auto") return CssLength.Auto
        for ((unit, make) in listOf<Pair<String, (Double) -> CssLength>>(
            "px" to CssLength::Px, "rem" to CssLength::Rem, "em" to CssLength::Em, "%" to CssLength::Percent,
            "vh" to CssLength::Vh, "vw" to CssLength::Vw, "fr" to CssLength::Fr,
        )) if (output.endsWith(unit)) output.dropLast(unit.length).toDoubleOrNull()?.let { return make(it) }
        error("cannot read upstream's length $output")
    }

    /** A Color prop as the runtime decodes it: a string, or a number or boolean as its JavaScript text. */
    private fun colorProp(v: OpenUIValue): OIUColor? = v.stringOrNull()?.let(OIUColor::Value)
        ?: (v.numberOrNull() ?: v.boolOrNull())?.let { OIUColor.Value(v.toJsString()) }

    @Test
    fun colorAcceptsAndRejectsExactlyWhatUpstreamsFgDoes() {
        val all = cases("fg")
        assertTrue(all.size > 100)
        for (c in all) {
            val prop = colorProp(c.input)
            if (c.input.stringOrNull() != null) {
                assertEquals(expectedColor(c.output), ColorValue.foreground(prop?.text), "fg(${c.input.toJson()})")
            } else {
                // A number or boolean becomes its text, which names no colour: no colour, as upstream.
                assertNull(c.output, "fg(${c.input.toJson()})")
                assertNull(IntelligentTheme.Light.fg(prop), "fg(${c.input.toJson()})")
            }
        }
    }

    @Test
    fun backgroundAcceptsAndRejectsExactlyWhatUpstreamsBgDoes() {
        for (c in cases("bg")) {
            val prop = colorProp(c.input)
            if (c.input.stringOrNull() != null) {
                assertEquals(expectedColor(c.output), ColorValue.background(prop?.text), "bg(${c.input.toJson()})")
            } else {
                assertNull(c.output)
                assertNull(IntelligentTheme.Light.bg(prop), "bg(${c.input.toJson()})")
            }
        }
    }

    @Test
    fun lengthAcceptsAndRejectsExactlyWhatUpstreamsSizeDoes() {
        val all = cases("size")
        assertTrue(all.size > 50)
        for (c in all) {
            val prop: OIULength? = c.input.numberOrNull()?.let(OIULength::Px)
                ?: c.input.stringOrNull()?.let(OIULength::Css)
                ?: c.input.boolOrNull()?.let { OIULength.Css(c.input.toJsString()) }
            assertEquals(expectedLength(c.output), CssLength.of(prop), "size(${c.input.toJson()})")
        }
    }

    @Test
    fun radiusAcceptsAndRejectsExactlyWhatUpstreamsRadiusDoes() {
        for (c in cases("radius")) {
            // A string is only ever a radius word (the runtime refuses "12px" as a Radius).
            val prop: OIURadius? = c.input.numberOrNull()?.let(OIURadius::Px)
                ?: c.input.stringOrNull()?.let { s -> OIURadiusWord.entries.firstOrNull { it.name == s }?.let(OIURadius::Word) }
            val name = c.output?.let { out -> ThemeFixture.tokenText.entries.firstOrNull { it.value == out }?.key }
            val expected = when {
                name != null -> RadiusValue.Token(RadiusToken.valueOf(name.removePrefix("radius").lowercase()))
                else -> (expectedLength(c.output) as? CssLength.Px)?.let { RadiusValue.Px(it.v) }
            }
            assertEquals(expected, RadiusValue.of(prop), "radius(${c.input.toJson()})")
        }
    }

    @Test
    fun spacingIsUpstreamsFourPixelSteps() {
        for (c in cases("space")) {
            // gap and padding are Double? props: the runtime reads a number only.
            assertEquals((expectedLength(c.output) as? CssLength.Px)?.v, spacePx(c.input.numberOrNull()), "space(${c.input.toJson()})")
        }
        assertEquals(12.dp, space(3.0))
        assertEquals(0.dp, space(-1.0))
        assertNull(space(null))
        assertNull(space(Double.NaN))
        assertNull(spacePx(4.5e307))
    }

    @Test
    fun aLengthResolvesForCompose() {
        assertEquals(ResolvedLength.Fixed(0.dp), OIULength.Px(-4.0).resolve())
        assertEquals(ResolvedLength.Fixed(120.dp), OIULength.Css("120px").resolve())
        assertEquals(ResolvedLength.Fixed(32.dp), OIULength.Css("2rem").resolve())
        assertEquals(ResolvedLength.Fraction(0.5f), OIULength.Css("50%").resolve())
        assertEquals(ResolvedLength.Auto, OIULength.Css("auto").resolve())
        assertNull(OIULength.Css("50vh").resolve())
        assertNull(OIULength.Css("12PX").resolve())
        assertNull((null as OIULength?).resolve())
        // A length too long for a Double stays finite, and a huge one is clamped for layout.
        val digits = "9".repeat(400)
        assertEquals(CssLength.Px(Double.MAX_VALUE), CssLength.text(digits))
        assertEquals(ResolvedLength.Fixed(MAX_LENGTH), OIULength.Css(digits).resolve())
    }

    @Test
    fun onColorUsesUpstreamsReadingAndThreshold() {
        val white = Color.White
        val dark = Rgba.hex(0x0d0d0d).toColor()
        for (value in listOf(" #Fff ", "#a2a2a2", "RGB(255 255 255)", "rgba(255, 255, 255, 0)")) assertEquals(dark, onColor(value), value)
        for (value in listOf("#000", "#a1a1a1", "rgb(255,0,0)")) assertEquals(white, onColor(value), value)
        for (value in listOf("white", "info", "#fff0", "#ffffffff", "rgb(100% 100% 100%)", "hsl(0 0% 100%)")) assertNull(onColor(value), value)
    }
}
