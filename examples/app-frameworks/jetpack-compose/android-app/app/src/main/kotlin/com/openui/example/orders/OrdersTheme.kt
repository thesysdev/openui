package com.openui.example.orders

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.openui.intelligentui.IntelligentColors
import com.openui.intelligentui.IntelligentTheme
import com.openui.intelligentui.IntelligentUITheme
import com.openui.intelligentui.OIUIcon
import com.openui.intelligentui.OIUIconSize

/**
 * One palette for the app and the answers: Material 3's colours are made from Intelligent UI's, and
 * both take the same light or dark [darkTheme] (the system's, unless the top bar's switch picked one). Dynamic (wallpaper) colour is off on purpose, so
 * the app always matches what the answers draw.
 */
@Composable
fun OrdersTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val theme = IntelligentTheme.of(darkTheme)
    MaterialTheme(colorScheme = orderColorScheme(theme.colors, darkTheme)) {
        IntelligentUITheme(darkTheme = darkTheme, theme = theme, content = content)
    }
}

/**
 * Material 3's colour roles filled from Intelligent UI's colours. Intelligent UI is ink on a canvas:
 * its washes (surface, border, ...) are ink at a low alpha, so they are laid over the canvas here to
 * give Material's containers solid colours.
 */
fun orderColorScheme(colors: IntelligentColors, dark: Boolean): ColorScheme = with(colors) {
    fun Color.onCanvas() = compositeOver(canvas)
    val base = if (dark) darkColorScheme() else lightColorScheme()
    base.copy(
        // Ink is Intelligent UI's accent: its primary buttons are ink with onInk text.
        primary = ink,
        onPrimary = onInk,
        primaryContainer = surfaceStrong.onCanvas(),   // the user's bubbles
        onPrimaryContainer = ink,
        inversePrimary = onInk,
        secondary = muted.onCanvas(),
        onSecondary = canvas,
        secondaryContainer = surface.onCanvas(),
        onSecondaryContainer = ink,
        tertiary = info,
        onTertiary = onInk,
        tertiaryContainer = infoSoft.onCanvas(),
        onTertiaryContainer = ink,
        background = canvas,
        onBackground = ink,
        surface = canvas,
        onSurface = ink,
        surfaceVariant = surface.onCanvas(),
        onSurfaceVariant = muted.onCanvas(),
        surfaceTint = ink,
        inverseSurface = ink,
        inverseOnSurface = canvas,
        error = danger,
        onError = canvas,
        errorContainer = dangerSoft.onCanvas(),
        onErrorContainer = danger,
        outline = borderStrong.onCanvas(),
        outlineVariant = border.onCanvas(),
        surfaceBright = canvas,
        surfaceDim = surfaceStrong.onCanvas(),
        surfaceContainerLowest = canvas,
        surfaceContainerLow = surface.onCanvas(),
        surfaceContainer = hover.onCanvas(),
        surfaceContainerHigh = pressed.onCanvas(),
        surfaceContainerHighest = borderStrong.onCanvas(),
    )
}

/** The top bar's light/dark switch: a sun in dark mode, a moon in light mode (Intelligent UI's own icons). */
@Composable
fun ThemeSwitch(dark: Boolean, onSwitch: () -> Unit) {
    val label = if (dark) "Switch to light mode" else "Switch to dark mode"
    IconButton(onClick = onSwitch, modifier = Modifier.semantics { contentDescription = label }) {
        OIUIcon(if (dark) "sun" else "moon", size = OIUIconSize.md)
    }
}
