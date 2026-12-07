package com.openui.example.orders

import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.junit4.v2.createComposeRule
import com.openui.intelligentui.IntelligentTheme
import com.openui.intelligentui.IntelligentUITheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The app and the answers take one palette from the system's light or dark setting. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class OrdersThemeTest {
    @get:Rule val compose = createComposeRule()

    private class Seen(val dark: Boolean, val background: Int, val primary: Int, val window: Int)

    private fun seen(): Seen {
        lateinit var seen: Seen
        compose.setContent {
            OrdersTheme {
                seen = Seen(
                    dark = IntelligentUITheme.current.isDark,
                    background = MaterialTheme.colorScheme.background.toArgb(),
                    primary = MaterialTheme.colorScheme.primary.toArgb(),
                    window = LocalContext.current.getColor(R.color.canvas),
                )
            }
        }
        compose.waitForIdle()
        return seen
    }

    @Test
    fun aLightSystemGivesTheLightPaletteToTheAppTheAnswersAndTheWindow() {
        val light = IntelligentTheme.Light.colors
        val seen = seen()
        assertEquals(false, seen.dark)
        assertEquals(light.canvas.toArgb(), seen.background)
        assertEquals(light.ink.toArgb(), seen.primary)
        assertEquals(light.canvas.toArgb(), seen.window)
    }

    @Test
    @Config(qualifiers = "night")
    fun aDarkSystemGivesTheDarkPaletteToTheAppTheAnswersAndTheWindow() {
        val dark = IntelligentTheme.Dark.colors
        val seen = seen()
        assertEquals(true, seen.dark)
        assertEquals(dark.canvas.toArgb(), seen.background)
        assertEquals(dark.ink.toArgb(), seen.primary)
        assertEquals(dark.canvas.toArgb(), seen.window)
    }
}
