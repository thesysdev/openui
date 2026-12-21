package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail

/** fixtures/intelligent-ui-theme.json: upstream's tokens resolved in light and dark, and its prop helpers on edge inputs. */
internal object ThemeFixture {
    val root: OpenUIObject by lazy {
        OpenUIValue.fromJson(javaClass.getResource("/fixtures/intelligent-ui-theme.json")!!.readText()) as OpenUIObject
    }

    fun mode(name: String): Map<String, String> = (root[name] as OpenUIObject).let { o -> o.keys.associateWith { o[it]!!.stringOrNull()!! } }

    /** Upstream's tokens.ts text for each token (`var(--openui-intelligent-ink, ...)`). */
    val tokenText: Map<String, String> by lazy { mode("tokens") }
}

/** Colours equal within Compose's float precision. */
internal fun assertClose(expected: Color, actual: Color, message: String, tolerance: Float = 2e-3f) {
    val close = abs(expected.red - actual.red) <= tolerance && abs(expected.green - actual.green) <= tolerance &&
        abs(expected.blue - actual.blue) <= tolerance && abs(expected.alpha - actual.alpha) <= tolerance
    assertTrue(close, "$message: expected $expected, got $actual")
}

/** The theme against upstream's own source, token by token, in both modes. */
@RunWith(RobolectricTestRunner::class)
class ThemeTest {
    private sealed interface Token {
        data class Paint(val color: Color) : Token
        data class Shadows(val layers: List<IntelligentShadow>) : Token
        data class Size(val dp: Dp) : Token
        data class Font(val mono: Boolean) : Token
    }

    /** This library's value for each of upstream's token names. */
    private fun tokens(t: IntelligentTheme): Map<String, Token> {
        val c = t.colors
        val colors = mapOf(
            "canvas" to c.canvas, "hover" to c.hover, "pressed" to c.pressed, "surface" to c.surface,
            "surfaceStrong" to c.surfaceStrong, "ink" to c.ink, "inkHover" to c.inkHover, "onInk" to c.onInk,
            "muted" to c.muted, "faint" to c.faint, "border" to c.border, "borderStrong" to c.borderStrong,
            "rangeTrack" to c.rangeTrack, "rangeThumb" to c.rangeThumb, "focus" to c.focus, "glass" to c.glass,
            "glassHover" to c.glassHover, "glassRing" to c.glassRing, "glassRingHover" to c.glassRingHover,
            "info" to c.info, "infoSoft" to c.infoSoft, "success" to c.success, "successSoft" to c.successSoft,
            "warning" to c.warning, "warningSoft" to c.warningSoft, "danger" to c.danger, "dangerSoft" to c.dangerSoft,
            "purple" to c.purple, "purpleSoft" to c.purpleSoft, "pink" to c.pink, "pinkSoft" to c.pinkSoft,
            "badgeNeutralSoft" to c.badgeNeutralSoft, "badgeSuccess" to c.badgeSuccess, "badgeSuccessSoft" to c.badgeSuccessSoft,
            "badgeWarning" to c.badgeWarning, "badgeWarningSoft" to c.badgeWarningSoft, "badgeDanger" to c.badgeDanger,
            "badgeDangerSoft" to c.badgeDangerSoft, "badgePurple" to c.badgePurple, "badgePurpleSoft" to c.badgePurpleSoft,
            "badgePink" to c.badgePink, "badgePinkSoft" to c.badgePinkSoft, "chart1" to c.chart1, "chart2" to c.chart2,
            "chart3" to c.chart3, "chart4" to c.chart4, "chart5" to c.chart5, "chart6" to c.chart6,
            "photoEmpty" to c.photoEmpty, "photoEmptyIcon" to c.photoEmptyIcon,
        ).mapValues { Token.Paint(it.value) }
        val sizes = mapOf(
            "spaceTight" to t.spacing.tight, "spaceInner" to t.spacing.inner, "spaceGroup" to t.spacing.group,
            "spaceGroupLg" to t.spacing.groupLg, "spaceSection" to t.spacing.section, "controlGap" to t.spacing.controlGap,
            "fieldGap" to t.spacing.fieldGap, "actionGap" to t.spacing.actionGap, "radiusSm" to t.radii.sm,
            "radiusMd" to t.radii.md, "radiusLg" to t.radii.lg, "radiusXl" to t.radii.xl,
        ).mapValues { Token.Size(it.value) }
        return colors + sizes + mapOf(
            "font" to Token.Font(mono = false), "mono" to Token.Font(mono = true),
            "shadow" to Token.Shadows(t.shadow), "shadowSm" to Token.Shadows(t.shadowSm),
        )
    }

    /** `0 4px 4px -2px oklch(0 0 0 / 0.05), 0 4px 8px -2px oklch(...)`. */
    private fun shadows(css: String): List<IntelligentShadow> = css.split("), ").map { layer ->
        val text = if (layer.endsWith(")")) layer else "$layer)"
        val colorAt = text.indexOf("oklch(")
        val l = text.substring(0, colorAt).trim().split(" ").map { it.removeSuffix("px").toFloat() }
        val color = (CssPaint.parse(text.substring(colorAt)) as CssPaint.Solid).color.toColor()
        IntelligentShadow(l[0].dp, l[1].dp, l[2].dp, l[3].dp, color)
    }

    private fun everyTokenIsUpstreams(mode: String) {
        val resolved = ThemeFixture.mode(mode)
        val ours = tokens(if (mode == "dark") IntelligentTheme.Dark else IntelligentTheme.Light)
        // The same tokens, no more and no fewer.
        assertEquals(resolved.keys, ours.keys)
        assertEquals(66, resolved.size)
        for ((name, css) in resolved) {
            when (val t = ours.getValue(name)) {
                is Token.Paint -> {
                    val theirs = CssPaint.parse(css) as? CssPaint.Solid ?: fail("$mode $name: cannot read upstream's $css")
                    assertClose(theirs.color.toColor(), t.color, "$mode $name ($css)")
                }
                is Token.Shadows -> {
                    val theirs = shadows(css)
                    assertEquals(theirs.size, t.layers.size, "$mode $name")
                    for ((a, b) in t.layers.zip(theirs)) {
                        assertEquals(listOf(b.x, b.y, b.blur, b.spread), listOf(a.x, a.y, a.blur, a.spread), "$mode $name")
                        assertClose(b.color, a.color, "$mode $name")
                    }
                }
                is Token.Size -> assertEquals(css, "${t.dp.value.toInt()}px", "$mode $name")
                // Upstream's web font, Inter, is not bundled: the platform default stands in; its mono stack is the platform's.
                is Token.Font -> assertEquals(
                    if (t.mono) "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" else "\"Inter\", sans-serif", css, "$mode $name",
                )
            }
        }
    }

    @Test fun everyLightTokenIsUpstreams() = everyTokenIsUpstreams("light")

    @Test fun everyDarkTokenIsUpstreams() = everyTokenIsUpstreams("dark")

    @Test
    fun theModesDifferWhereUpstreamsDo() {
        val light = IntelligentTheme.Light
        val dark = IntelligentTheme.Dark
        assertNotEquals(light, dark)
        assertNotEquals(light.colors.ink, dark.colors.ink)
        assertNotEquals(light.colors.canvas, dark.colors.canvas)
        // The soft tints, charts, spacing and radii are shared.
        assertEquals(light.colors.successSoft, dark.colors.successSoft)
        assertEquals(light.colors.chart1, dark.colors.chart1)
        assertEquals(light.radii, dark.radii)
        assertEquals(light.spacing, dark.spacing)
        assertEquals(dark, IntelligentTheme.of(dark = true))
        assertEquals(light, IntelligentTheme.of(dark = false))
    }

    @Test
    fun theTypeScaleIsUpstreams() {
        val t = IntelligentTheme.Light.typography
        assertEquals(listOf(15f, 17f, 21f, 25f, 32f, 40f), listOf(t.titleSm, t.titleMd, t.titleLg, t.titleXl, t.title2xl, t.title3xl).map { it.fontSize.value })
        assertEquals(17f * 1.4f, t.titleMd.lineHeight.value, 1e-4f)
        assertEquals(640, t.titleMd.fontWeight?.weight)
        assertEquals(listOf(12f, 14f, 16f, 18f), listOf(t.textXs, t.textSm, t.textMd, t.textLg).map { it.fontSize.value })
        assertEquals(androidx.compose.ui.text.font.FontFamily.Monospace, t.code.fontFamily)
    }

    @Test
    fun aTokenOrRadiusPropResolvesThroughTheTheme() {
        val light = IntelligentTheme.Light
        assertEquals(light.colors.infoSoft, light.bg(OIUColor.Value("info")))
        assertEquals(light.colors.info, light.fg(OIUColor.Value("info")))
        assertEquals(light.colors.chart3, light.fg(OIUColor.Value("chart3")))
        assertEquals(light.colors.surfaceStrong, light.bg(OIUColor.Value("surface-strong")))
        assertNull(light.fg(OIUColor.Value("surface-strong")))   // only a background token; not a CSS colour either
        assertClose(light.colors.chart1, light.fg(OIUColor.Value("#0285ff"))!!, "raw hex")
        assertNull(light.fg(OIUColor.Value("not a colour")))
        assertNull(light.fg(OIUColor.Value("url(x)")))
        assertNull(light.fg(null))
        assertEquals(Color.Red, light.fg(OIUColor.Value("currentColor"), current = Color.Red))
        assertEquals(light.colors.ink, light.fg(OIUColor.Value("currentColor")))
        for (token in ColorToken.entries) {
            assertEquals(IntelligentTheme.Dark.color(token), IntelligentTheme.Dark.paint(ColorValue.Token(token), Color.Unspecified))
        }
        assertEquals(6.dp, light.radius(OIURadius.Word(OIURadiusWord.sm)))
        assertEquals(14.dp, light.radius(OIURadius.Word(OIURadiusWord.xl)))
        assertEquals(999.dp, light.radius(OIURadius.Word(OIURadiusWord.full)))
        assertEquals(0.dp, light.radius(OIURadius.Px(-3.0)))
        assertNull(light.radius(null))
        assertNotNull(light.shape(OIURadius.Px(8.0)))
    }

    @Test
    fun onColorChangesInkAndWhatMixesFromIt() {
        for (base in listOf(IntelligentTheme.Light, IntelligentTheme.Dark)) {
            for ((raw, expected, inverse) in listOf(Triple("#fff", 0x0d0d0d, 0xffffff), Triple("#000", 0xffffff, 0x0d0d0d))) {
                val ink = Rgba.hex(expected).toColor()
                val theme = base.onBackground(OIUColor.Value(raw))
                assertEquals(ink, theme.colors.ink)
                assertClose(ink.copy(alpha = 0.72f), theme.colors.muted, "muted")
                assertClose(ink.copy(alpha = 0.55f), theme.colors.faint, "faint")
                assertClose(ink.copy(alpha = 0.04f), theme.colors.surface, "surface")
                assertEquals(Rgba.hex(inverse).toColor(), theme.colors.onInk)
                assertEquals(base.colors.canvas, theme.colors.canvas)
                assertEquals(base.colors.success, theme.colors.success)
            }
            // A token background follows the theme: nothing changes.
            assertTrue(base.onBackground(OIUColor.Value("info")) === base)
            assertTrue(base.onBackground(null) === base)
        }
    }

    // ---- Providing the theme ----

    private fun <T> seen(content: @Composable () -> T, wrap: @Composable (@Composable () -> Unit) -> Unit): T {
        var value: T? = null
        val scene = RenderScene(20, 20, Density(1f)) { wrap { value = content() } }
        try { scene.render() } finally { scene.close() }
        @Suppress("UNCHECKED_CAST")
        return value as T
    }

    @Test
    fun withoutAProviderTheSystemModeIsFollowed() {
        val (theme, systemDark) = seen({ IntelligentUITheme.current to isSystemInDarkTheme() }) { Box { it() } }
        assertEquals(IntelligentTheme.of(systemDark), theme)
    }

    @Test
    fun theHostCanForceAModeOrItsOwnTheme() {
        assertEquals(IntelligentTheme.Dark, seen({ IntelligentUITheme.current }) { IntelligentUITheme(darkTheme = true) { it() } })
        assertEquals(IntelligentTheme.Light, seen({ IntelligentUITheme.current }) { IntelligentUITheme(darkTheme = false) { it() } })
        val brand = IntelligentTheme.Light.copy(colors = IntelligentTheme.Light.colors.copy(chart1 = Color.Magenta))
        assertEquals(Color.Magenta, seen({ IntelligentUITheme.colors.chart1 }) { IntelligentUITheme(theme = brand) { it() } })
        // String children draw in the body style, in ink.
        val style = seen({ inheritedTextStyle }) { IntelligentUITheme(darkTheme = true) { it() } }
        assertEquals(IntelligentTheme.Dark.colors.ink, style.color)
        assertEquals(16f, style.fontSize.value)
    }

    @Test
    fun theRootThemeDefersToAnOuterOneAndContentColorIsInherited() {
        assertEquals(IntelligentTheme.Dark, seen({ IntelligentUITheme.current }) { IntelligentUITheme(darkTheme = true) { OIURootTheme(it) } })
        assertEquals(Color.Red, seen({ IntelligentUITheme.contentColor }) { OIUContentColor(Color.Red, it) })
        assertEquals(IntelligentTheme.Light.colors.ink, seen({ IntelligentUITheme.contentColor }) { IntelligentUITheme(darkTheme = false) { it() } })
        val onBlack = seen({ IntelligentUITheme.contentColor }) { OIUOnBackground(OIUColor.Value("#000000"), it) }
        assertEquals(Color.White, onBlack)
    }
}
