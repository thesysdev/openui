package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.unit.dp
import kotlin.test.Test
import kotlin.test.assertEquals

@RunWith(RobolectricTestRunner::class)
class IconTest {
    @Test
    fun sizeTokensAndFallbackName() {
        assertEquals(listOf(14.dp, 18.dp, 24.dp, 32.dp), OIUIconSize.entries.map(::iconSide))
        assertEquals(18.dp, iconSide(null))
        assertEquals(Lucide.canonicalName("circle-dot"), Lucide.canonicalName("unrecognized-icon"))
    }

    @Test
    fun iconExampleDraws() = screen {
        show(Render.example("Icon-1"))
        assertEquals(emptyList(), lastErrors)
        assertEquals(listOf("an unknown name"), texts())
    }

    @Test
    fun examplesThatEmbedIconsDraw() {
        // Popover-1 is pinned in GalleryTest: its lone Icon trigger is not a string or a list of components.
        for (name in listOf("Carousel-1", "Pressable-1", "Text-2")) screen {
            show(Render.example(name))
            assertEquals(emptyList(), lastErrors, name)
        }
    }
}
