// The library's light and dark themes: every token of upstream's shared/tokens.ts, resolved as a page
// with no overrides resolves it (the library's defaultThemes.ts for chart colours, spacing, radii and
// the mono font; react-components' defaultTheme.ts for every colour a token falls back to). Checked
// token by token against fixtures/intelligent-ui-theme.json.
//
// Deviations from upstream, on purpose (as in the Swift port):
// - With no mode set, the views follow the system's light or dark setting; upstream draws light.
// - Upstream's web font Inter is not bundled (its OFL licence is not approved here): the platform's
//   default font stands in, and `FontFamily.Monospace` for the mono stack.
// - Colours are clamped to sRGB (Compose's default colour space); upstream's oklch() values may sit
//   slightly outside it.
// - Title's smaller sizes on a viewport under 640px are not applied.
package com.openui.intelligentui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The library's colours for one mode, by upstream's token names (`--openui-intelligent-*`). */
@Immutable
public data class IntelligentColors(
    // Base colours.
    public val canvas: Color,
    public val ink: Color,
    public val inkHover: Color,
    public val onInk: Color,
    public val muted: Color,
    public val faint: Color,
    // Ink washes.
    public val hover: Color,
    public val pressed: Color,
    public val surface: Color,
    public val surfaceStrong: Color,
    public val border: Color,
    public val borderStrong: Color,
    public val rangeTrack: Color,
    public val rangeThumb: Color,
    public val focus: Color,
    // Glass.
    public val glass: Color,
    public val glassHover: Color,
    public val glassRing: Color,
    public val glassRingHover: Color,
    // Status colours and their soft tints.
    public val info: Color,
    public val infoSoft: Color,
    public val success: Color,
    public val successSoft: Color,
    public val warning: Color,
    public val warningSoft: Color,
    public val danger: Color,
    public val dangerSoft: Color,
    public val purple: Color,
    public val purpleSoft: Color,
    public val pink: Color,
    public val pinkSoft: Color,
    // Badges.
    public val badgeNeutralSoft: Color,
    public val badgeSuccess: Color,
    public val badgeSuccessSoft: Color,
    public val badgeWarning: Color,
    public val badgeWarningSoft: Color,
    public val badgeDanger: Color,
    public val badgeDangerSoft: Color,
    public val badgePurple: Color,
    public val badgePurpleSoft: Color,
    public val badgePink: Color,
    public val badgePinkSoft: Color,
    // Charts.
    public val chart1: Color,
    public val chart2: Color,
    public val chart3: Color,
    public val chart4: Color,
    public val chart5: Color,
    public val chart6: Color,
    // Photo placeholder.
    public val photoEmpty: Color,
    public val photoEmptyIcon: Color,
) {
    /** The six chart colours in order (chart1 to chart6). */
    public val charts: List<Color> get() = listOf(chart1, chart2, chart3, chart4, chart5, chart6)
}

/** One shadow layer, as CSS `box-shadow` writes it. */
@Immutable
public data class IntelligentShadow(public val x: Dp, public val y: Dp, public val blur: Dp, public val spread: Dp, public val color: Color)

/**
 * The type scale (upstream's font sizes, CSS line heights and weights). Every style uses the platform's
 * default font, except [code] (`FontFamily.Monospace`). Colours are left unset: components take them
 * from the colours ([IntelligentColors.ink], [IntelligentColors.muted], ...).
 */
@Immutable
public data class IntelligentTypography(
    /** Plain text: what a string child and Text without a size draw in (16/1.6). */
    public val body: TextStyle = style(16, 1.6),
    /** Text size xs (12/1.6). */
    public val textXs: TextStyle = style(12, 1.6),
    /** Text size sm (14/1.55). */
    public val textSm: TextStyle = style(14, 1.55),
    /** Text size md (16/1.6). */
    public val textMd: TextStyle = style(16, 1.6),
    /** Text size lg (18/1.55). */
    public val textLg: TextStyle = style(18, 1.55),
    /** Caption (12/1.6; drawn muted). */
    public val caption: TextStyle = style(12, 1.6),
    /** A field's label (16/1.5, weight 440). */
    public val label: TextStyle = style(16, 1.5, weight = 440, tracking = -0.16),
    /** Title sm (15/1.5). Titles are weight 640 with tabular figures. */
    public val titleSm: TextStyle = title(15, 1.5),
    /** Title md, the default (17/1.4). */
    public val titleMd: TextStyle = title(17, 1.4, tracking = -0.2),
    /** Title lg (21/1.3). */
    public val titleLg: TextStyle = title(21, 1.3, tracking = -0.55),
    /** Title xl (25/1.2). */
    public val titleXl: TextStyle = title(25, 1.2, tracking = -0.8),
    /** Title 2xl (32/1.15). */
    public val title2xl: TextStyle = title(32, 1.15, tracking = -1.0),
    /** Title 3xl (40/1.1). */
    public val title3xl: TextStyle = title(40, 1.1, tracking = -1.4),
    /** Code and other monospaced text (13/1.6). */
    public val code: TextStyle = style(13, 1.6).copy(fontFamily = FontFamily.Monospace),
    /** Text's `normal` weight (440). */
    public val normal: FontWeight = FontWeight(440),
    /** Text's `medium` weight (560); also Button's. */
    public val medium: FontWeight = FontWeight(560),
    /** Text's `semibold` weight (640); also `**strong**` runs and titles. */
    public val semibold: FontWeight = FontWeight(640),
) {
    private companion object {
        /** CSS line boxes: the extra line height split evenly above and below each line. */
        val CSS_LINES = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)

        fun style(size: Int, lineHeight: Double, weight: Int = 400, tracking: Double = 0.0) = TextStyle(
            fontFamily = FontFamily.Default,
            fontSize = size.sp,
            fontWeight = FontWeight(weight),
            lineHeight = (size * lineHeight).sp,
            letterSpacing = tracking.sp,
            lineHeightStyle = CSS_LINES,
        )

        fun title(size: Int, lineHeight: Double, tracking: Double = 0.0) =
            style(size, lineHeight, weight = 640, tracking = tracking).copy(fontFeatureSettings = "tnum")
    }
}

/** Corner radii (upstream's radiusSm to radiusXl). A Radius prop's "full" is [full]. */
@Immutable
public data class IntelligentRadii(
    public val sm: Dp = 6.dp,
    public val md: Dp = 10.dp,
    public val lg: Dp = 12.dp,
    public val xl: Dp = 14.dp,
) {
    /** "full": upstream's 999px. */
    public val full: Dp get() = 999.dp
}

/** Spacing tokens. A gap or padding prop counts 4dp steps instead (see `space`). */
@Immutable
public data class IntelligentSpacing(
    public val tight: Dp = 4.dp,
    public val inner: Dp = 8.dp,
    public val group: Dp = 12.dp,
    public val groupLg: Dp = 16.dp,
    public val section: Dp = 24.dp,
    public val controlGap: Dp = 8.dp,
    public val fieldGap: Dp = 24.dp,
    public val actionGap: Dp = 40.dp,
)

/**
 * The Intelligent UI library's theme for one mode: [colors], [typography], [radii], [spacing] and the
 * two shadows. Immutable; derive your own with `copy`:
 *
 * ```kotlin
 * val brand = IntelligentTheme.Light.copy(colors = IntelligentTheme.Light.colors.copy(chart1 = Color(0xFF7C3AED)))
 * IntelligentUITheme(theme = brand) { OpenUIView(...) }
 * ```
 */
@Immutable
public data class IntelligentTheme(
    public val isDark: Boolean,
    public val colors: IntelligentColors,
    public val typography: IntelligentTypography = IntelligentTypography(),
    public val radii: IntelligentRadii = IntelligentRadii(),
    public val spacing: IntelligentSpacing = IntelligentSpacing(),
    /** Cards and popovers (upstream's `shadow`). */
    public val shadow: List<IntelligentShadow> = emptyList(),
    /** Small raised controls (upstream's `shadowSm`). */
    public val shadowSm: List<IntelligentShadow> = emptyList(),
) {
    public companion object {
        /** The light theme: upstream's defaults. */
        public val Light: IntelligentTheme = ThemeDefaults.make(ThemeDefaults.light, dark = false)

        /** The dark theme: upstream's defaults. */
        public val Dark: IntelligentTheme = ThemeDefaults.make(ThemeDefaults.dark, dark = true)

        /** [Dark] or [Light]. */
        public fun of(dark: Boolean): IntelligentTheme = if (dark) Dark else Light
    }
}

/** What react-components' default theme gives a mode, and every token derived from it as tokens.ts does. */
internal object ThemeDefaults {
    class Base(
        val canvas: Rgba, val ink: Rgba, val secondary: Rgba,
        val success: Rgba, val warning: Rgba, val danger: Rgba, val purple: Rgba, val pink: Rgba,
        val shadow: List<IntelligentShadow>, val shadowSm: List<IntelligentShadow>,
    )

    // react-components' swatches.ts, the shades its defaultTheme.ts uses.
    private val neutral25 = Rgba.oklch(0.994, 0.0, 89.876)
    private val neutral50 = Rgba.oklch(0.985, 0.0, 89.876)
    private val neutral900 = Rgba.oklch(0.205, 0.0, 0.0)
    private val neutral1000 = Rgba.oklch(0.097, 0.0, 0.0)

    // The soft tints are the same in both modes.
    private val successSoft = Rgba.oklch(0.627, 0.17, 149.214).withAlphaScaled(0.12)    // green 600
    private val warningSoft = Rgba.oklch(0.795, 0.162, 86.047).withAlphaScaled(0.16)   // yellow 500
    private val dangerSoft = Rgba.oklch(0.577, 0.215, 27.325).withAlphaScaled(0.12)    // red 600
    private val purpleSoft = Rgba.oklch(0.627, 0.233, 303.9).withAlphaScaled(0.12)     // purple 500
    private val pinkSoft = Rgba.oklch(0.592, 0.218, 0.584).withAlphaScaled(0.12)       // pink 600

    private fun shadow(vararg layers: DoubleArray) = layers.map {
        IntelligentShadow(it[0].dp(), it[1].dp(), it[2].dp(), it[3].dp(), Rgba.oklch(0.0, 0.0, 0.0, it[4]).toColor())
    }
    private fun Double.dp(): Dp = toFloat().dp

    val light = Base(
        canvas = neutral25, ink = neutral1000, secondary = neutral1000.withAlphaScaled(0.6),
        success = Rgba.oklch(0.448, 0.108, 151.328),   // green 800
        warning = Rgba.oklch(0.476, 0.103, 61.907),    // yellow 800
        danger = Rgba.oklch(0.505, 0.19, 27.518),      // red 700
        purple = Rgba.oklch(0.438, 0.198, 303.724),    // purple 800
        pink = Rgba.oklch(0.459, 0.17, 3.815),         // pink 800
        shadow = shadow(doubleArrayOf(0.0, 4.0, 4.0, -2.0, 0.05), doubleArrayOf(0.0, 4.0, 8.0, -2.0, 0.04)),   // shadowL
        shadowSm = shadow(doubleArrayOf(0.0, 1.0, 3.0, -2.0, 0.02), doubleArrayOf(0.0, 2.0, 5.0, -2.0, 0.04)), // shadowS
    )

    val dark = Base(
        canvas = neutral900, ink = neutral50, secondary = neutral50.withAlphaScaled(0.6),
        success = Rgba.oklch(0.871, 0.136, 154.449),   // green 300
        warning = Rgba.oklch(0.905, 0.166, 98.111),    // yellow 300
        danger = Rgba.oklch(0.808, 0.103, 19.571),     // red 300
        purple = Rgba.oklch(0.827, 0.108, 306.383),    // purple 300
        pink = Rgba.oklch(0.823, 0.11, 346.018),       // pink 300
        shadow = shadow(doubleArrayOf(0.0, 4.0, 4.0, -2.0, 0.12), doubleArrayOf(0.0, 4.0, 8.0, -2.0, 0.10)),
        shadowSm = shadow(doubleArrayOf(0.0, 1.0, 3.0, -2.0, 0.06), doubleArrayOf(0.0, 2.0, 5.0, -2.0, 0.10)),
    )

    fun make(base: Base, dark: Boolean): IntelligentTheme = IntelligentTheme(
        isDark = dark,
        colors = colors(
            canvas = base.canvas, ink = base.ink, onInk = base.canvas, muted = base.secondary, faint = base.secondary,
            success = base.success, warning = base.warning, danger = base.danger, purple = base.purple, pink = base.pink,
        ),
        shadow = base.shadow,
        shadowSm = base.shadowSm,
    )

    /** Every colour token as upstream's tokens.ts derives it from the base colours. */
    fun colors(
        canvas: Rgba, ink: Rgba, onInk: Rgba, muted: Rgba, faint: Rgba,
        success: Rgba, warning: Rgba, danger: Rgba, purple: Rgba, pink: Rgba,
        chart: List<Color> = CHARTS,
        softs: List<Rgba> = listOf(successSoft, warningSoft, dangerSoft, purpleSoft, pinkSoft),
    ): IntelligentColors {
        fun wash(fraction: Double) = ink.withAlphaScaled(fraction).toColor()
        val (successS, warningS, dangerS, purpleS, pinkS) = softs.map { it.toColor() }
        return IntelligentColors(
            canvas = canvas.toColor(),
            ink = ink.toColor(),
            inkHover = ink.mixedInOklch(0.82, canvas).toColor(),
            onInk = onInk.toColor(),
            muted = muted.toColor(),
            faint = faint.toColor(),
            hover = wash(0.05),
            pressed = wash(0.08),
            surface = wash(0.04),
            surfaceStrong = wash(0.08),
            border = wash(0.08),
            borderStrong = wash(0.10),
            rangeTrack = wash(0.06),
            rangeThumb = ink.toColor(),
            focus = ink.toColor(),
            glass = canvas.withAlphaScaled(0.70).toColor(),
            glassHover = canvas.withAlphaScaled(0.85).toColor(),
            glassRing = canvas.withAlphaScaled(0.70).toColor(),
            glassRingHover = canvas.withAlphaScaled(0.85).toColor(),
            info = ink.toColor(),
            infoSoft = wash(0.06),
            success = success.toColor(),
            successSoft = successS,
            warning = warning.toColor(),
            warningSoft = warningS,
            danger = danger.toColor(),
            dangerSoft = dangerS,
            purple = purple.toColor(),
            purpleSoft = purpleS,
            pink = pink.toColor(),
            pinkSoft = pinkS,
            badgeNeutralSoft = wash(0.06),
            badgeSuccess = success.toColor(),
            badgeSuccessSoft = successS,
            badgeWarning = warning.toColor(),
            badgeWarningSoft = warningS,
            badgeDanger = danger.toColor(),
            badgeDangerSoft = dangerS,
            badgePurple = purple.toColor(),
            badgePurpleSoft = purpleS,
            badgePink = pink.toColor(),
            badgePinkSoft = pinkS,
            chart1 = chart[0], chart2 = chart[1], chart3 = chart[2], chart4 = chart[3], chart5 = chart[4], chart6 = chart[5],
            photoEmpty = wash(0.04),
            photoEmptyIcon = wash(0.10),
        )
    }

    private val CHARTS = listOf(0x0285ff, 0x00a67d, 0x8b5cf6, 0xf4a340, 0xe46d91, 0x4b9ca6).map { Rgba.hex(it).toColor() }
}

// ---- Resolving prop values ----

/** A colour token's value in this theme. */
internal fun IntelligentTheme.color(token: ColorToken): Color = with(colors) {
    when (token) {
        ColorToken.ink -> ink
        ColorToken.muted -> muted
        ColorToken.faint -> faint
        ColorToken.canvas -> canvas
        ColorToken.surface -> surface
        ColorToken.surfaceStrong -> surfaceStrong
        ColorToken.border -> border
        ColorToken.info -> info
        ColorToken.success -> success
        ColorToken.warning -> warning
        ColorToken.danger -> danger
        ColorToken.purple -> purple
        ColorToken.pink -> pink
        ColorToken.infoSoft -> infoSoft
        ColorToken.successSoft -> successSoft
        ColorToken.warningSoft -> warningSoft
        ColorToken.dangerSoft -> dangerSoft
        ColorToken.purpleSoft -> purpleSoft
        ColorToken.pinkSoft -> pinkSoft
        ColorToken.chart1 -> chart1
        ColorToken.chart2 -> chart2
        ColorToken.chart3 -> chart3
        ColorToken.chart4 -> chart4
        ColorToken.chart5 -> chart5
        ColorToken.chart6 -> chart6
    }
}

/** What a resolved Color prop paints; `currentColor` paints [current]. Null when the CSS names no colour. */
internal fun IntelligentTheme.paint(value: ColorValue?, current: Color): Color? = when (value) {
    is ColorValue.Token -> color(value.token)
    is ColorValue.Css -> when (val p = CssPaint.parse(value.text)) {
        is CssPaint.Solid -> p.color.toColor()
        CssPaint.CurrentColor -> current
        null -> null
    }
    null -> null
}

/**
 * A Color prop as a text, icon or stroke colour (upstream's `fg`): a token's colour or a CSS colour.
 * Null when the prop is absent, unsafe or names no colour: the caller then uses its default.
 * `currentColor` is [current] (the inherited content colour by default).
 */
internal fun IntelligentTheme.fg(value: OIUColor?, current: Color = colors.ink): Color? =
    paint(ColorValue.foreground(value?.text), current)

/** A Color prop as a background (upstream's `bg`): like [fg], but a status token is its soft tint and `surface-strong`/`border` are allowed. */
internal fun IntelligentTheme.bg(value: OIUColor?, current: Color = colors.ink): Color? =
    paint(ColorValue.background(value?.text), current)

/** A Radius prop in dp: "sm" to "xl" are [IntelligentRadii], "full" is 999dp, px as given; null when absent. */
internal fun IntelligentTheme.radius(value: OIURadius?): Dp? = when (val r = RadiusValue.of(value)) {
    is RadiusValue.Token -> when (r.token) {
        RadiusToken.sm -> radii.sm
        RadiusToken.md -> radii.md
        RadiusToken.lg -> radii.lg
        RadiusToken.xl -> radii.xl
    }
    is RadiusValue.Px -> minOf(r.v, MAX_LENGTH.value.toDouble()).toFloat().dp
    null -> null
}

/** A Radius prop as a rounded shape, or null when absent. */
internal fun IntelligentTheme.shape(value: OIURadius?): Shape? = radius(value)?.let { RoundedCornerShape(it) }

/**
 * The theme for content on a model-chosen raw background (upstream's `onColor`): when [background] is
 * a hex or rgb() colour, ink becomes the readable `#0d0d0d` or white and everything mixed from ink
 * (muted, faint, washes, borders, onInk) follows it. A token background or no background: this theme.
 */
internal fun IntelligentTheme.onBackground(background: OIUColor?): IntelligentTheme {
    val ink = background?.let { onColorRgba(it.text) } ?: return this
    val white = ink == Rgba.hex(0xffffff)
    val c = colors
    return copy(
        colors = ThemeDefaults.colors(
            canvas = Rgba.of(c.canvas), ink = ink, onInk = Rgba.hex(if (white) 0x0d0d0d else 0xffffff),
            muted = ink.withAlphaScaled(0.72), faint = ink.withAlphaScaled(0.55),
            success = Rgba.of(c.success), warning = Rgba.of(c.warning), danger = Rgba.of(c.danger),
            purple = Rgba.of(c.purple), pink = Rgba.of(c.pink), chart = c.charts,
            softs = listOf(c.successSoft, c.warningSoft, c.dangerSoft, c.purpleSoft, c.pinkSoft).map(Rgba::of),
        ).copy(
            // Badge colours are their own tokens in upstream; onColor leaves them.
            badgeSuccess = c.badgeSuccess, badgeWarning = c.badgeWarning, badgeDanger = c.badgeDanger,
            badgePurple = c.badgePurple, badgePink = c.badgePink,
        ),
    )
}

// ---- Providing and reading the theme ----

/**
 * The theme an [IntelligentUITheme] above provides; null when none is (then the library follows the
 * system's light or dark setting). Read it through [IntelligentUITheme.current].
 */
internal val LocalIntelligentTheme = compositionLocalOf<IntelligentTheme?> { null }

/** The colour text and icons inherit here (CSS `color`); null is the theme's ink. Set with [OIUContentColor]. */
internal val LocalOIUContentColor = compositionLocalOf<Color?> { null }

/**
 * Themes the Intelligent UI library's views inside [content]: [theme] in light or dark. By default it
 * follows the system's setting with the library's own [IntelligentTheme.Light] and [IntelligentTheme.Dark].
 *
 * ```kotlin
 * IntelligentUITheme { OpenUIView(text, streaming, OpenUILibrary.IntelligentUI) }               // system mode
 * IntelligentUITheme(darkTheme = true) { ... }                                                  // forced dark
 * IntelligentUITheme(theme = IntelligentTheme.Light.copy(colors = myColors)) { ... }            // your colours
 * ```
 *
 * Without one, the library's views follow the system setting by themselves. A nested one replaces the
 * outer one for its content. Plain string children draw in its body style, in ink (the library's own
 * text style, not the runtime's static `LocalOpenUITextStyle`: changing a static local would redraw
 * every child, see rememberOIUDraw).
 */
@Composable
public fun IntelligentUITheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    theme: IntelligentTheme = IntelligentTheme.of(darkTheme),
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalIntelligentTheme provides theme,
        LocalOIUContentColor provides null,
        LocalOIUTextStyle provides theme.typography.body.copy(color = theme.colors.ink),
        content = content,
    )
}

/** Reads the library's theme where it is drawn, as `MaterialTheme` does: `IntelligentUITheme.colors.ink`. */
public object IntelligentUITheme {
    /** The theme here: the nearest [IntelligentUITheme]'s, else the system mode's default. */
    public val current: IntelligentTheme
        @Composable @ReadOnlyComposable get() = LocalIntelligentTheme.current ?: IntelligentTheme.of(isSystemInDarkTheme())

    public val colors: IntelligentColors @Composable @ReadOnlyComposable get() = current.colors
    public val typography: IntelligentTypography @Composable @ReadOnlyComposable get() = current.typography
    public val radii: IntelligentRadii @Composable @ReadOnlyComposable get() = current.radii
    public val spacing: IntelligentSpacing @Composable @ReadOnlyComposable get() = current.spacing

    /** The colour text and icons inherit here: a parent's [OIUContentColor], else ink. */
    internal val contentColor: Color
        @Composable @ReadOnlyComposable get() = LocalOIUContentColor.current ?: colors.ink

    /** Plain text here: the body style in [contentColor]. The default style of slot text. */
    internal val textStyle: TextStyle
        @Composable @ReadOnlyComposable get() = typography.body.copy(color = contentColor)
}

/**
 * Upstream's RootTheme: [content] inside the system-mode [IntelligentUITheme] unless one is already
 * above. The root Col draws through it, so plain string children get the library's body style.
 */
@Composable
internal fun OIURootTheme(content: @Composable () -> Unit) {
    if (LocalIntelligentTheme.current != null) content() else IntelligentUITheme(content = content)
}

/**
 * Sets the colour text and icons inherit inside [content] (CSS `color` on a parent): read by
 * [IntelligentUITheme.contentColor], [LucideIcon] callers and string children ([LocalOIUTextStyle]).
 */
@Composable
internal fun OIUContentColor(color: Color, content: @Composable () -> Unit) {
    CompositionLocalProvider(
        LocalOIUContentColor provides color,
        LocalOIUTextStyle provides LocalOIUTextStyle.current.copy(color = color),
        content = content,
    )
}

/**
 * [content] on a model-chosen [background] (Box, Card, Pressable): on a raw hex or rgb() colour the
 * theme's ink and everything mixed from it switch to a readable colour ([onBackground]); on a token
 * or no background nothing changes.
 */
@Composable
internal fun OIUOnBackground(background: OIUColor?, content: @Composable () -> Unit) {
    val theme = IntelligentUITheme.current
    val on = theme.onBackground(background)
    // One provider either way: switching between drawing the content bare and inside a provider would
    // draw it anew when the background streams in.
    val style = LocalOIUTextStyle.current
    CompositionLocalProvider(
        LocalIntelligentTheme provides on,
        LocalOIUContentColor provides if (on === theme) LocalOIUContentColor.current else null,
        LocalOIUTextStyle provides if (on === theme) style else style.copy(color = on.colors.ink),
        content = content,
    )
}

/**
 * Draws a theme shadow ([IntelligentTheme.shadow] or [IntelligentTheme.shadowSm]) behind this element
 * in [shape], layer by layer as CSS `box-shadow` (the first layer on top).
 */
internal fun Modifier.oiuShadow(layers: List<IntelligentShadow>, shape: Shape): Modifier =
    layers.asReversed().fold(this) { m, l ->
        m.dropShadow(shape, Shadow(radius = l.blur, color = l.color, spread = l.spread, offset = DpOffset(l.x, l.y)))
    }
