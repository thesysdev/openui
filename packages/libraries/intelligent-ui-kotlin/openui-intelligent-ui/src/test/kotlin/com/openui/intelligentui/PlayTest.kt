package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.geometry.Offset
import kotlinx.coroutines.Dispatchers
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.state.ToggleableState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class PlayTest {
    @Test
    fun flashcardFlipsAndKeepsItsHeight() = screen {
        show("""root = Col([Flashcard("Front", [Title("Back"), Title("A second line")], "Reveal")])""")
        fun card() = nodes(true).single { it.config.contains(SemanticsActions.OnClick) }
        assertEquals(ToggleableState.Off, prop(card(), SemanticsProperties.ToggleableState))
        assertTrue(label(card()).contains("Front"))
        assertFalse(label(card()).contains("Back"))
        val height = card().size.height
        click(label(card()))
        frames(35)
        assertEquals(ToggleableState.On, prop(card(), SemanticsProperties.ToggleableState))
        assertTrue(label(card()).contains("Back"))
        assertFalse(label(card()).contains("Front"))
        assertEquals(height, card().size.height)
        tap(Offset(40f, 80f))
        frames(35)
        assertEquals(ToggleableState.Off, prop(card(), SemanticsProperties.ToggleableState))
        assertEquals(emptyList(), lastErrors)
    }

    @Test
    fun celebrationRequiresASettledRisingEdge() {
        val trigger = CelebrationTrigger()
        assertFalse(trigger.update(true, paused = true))
        assertFalse(trigger.update(true, paused = false))
        assertFalse(trigger.update(false, paused = false))
        assertFalse(trigger.update(true, paused = true))
        assertTrue(trigger.update(true, paused = false))
        assertFalse(trigger.update(true, paused = false))
        assertFalse(trigger.update(false, paused = false))
        assertTrue(trigger.update(true, paused = false))
    }

    @Test
    fun flashcardExamplesDraw() {
        for (name in listOf("Flashcard-1", "Flashcard-2")) screen {
            show(Render.example(name))
            assertEquals(emptyList(), lastErrors, name)
            assertTrue(nodes(true).any { prop(it, SemanticsProperties.ToggleableState) == ToggleableState.Off }, name)
        }
    }

    @Test
    fun celebrationDrawsParticlesAndRespectsDurationScale() {
        for (scale in listOf(1f, 0f)) {
            val condition = mutableStateOf(false)
            val motion = object : MotionDurationScale {
                override val scaleFactor: Float = scale
            }
            val scene = RenderScene(180, 200, coroutineContext = Dispatchers.Unconfined + motion) {
                Column {
                    BasicText("Score")
                    OIUCelebration(condition.value)
                }
            }
            try {
                scene.encodedFrame(0)
                val before = scene.encodedFrame(16_000_000L)
                condition.value = true
                repeat(24) { scene.encodedFrame((it + 2) * 16_000_000L) }
                val during = scene.encodedFrame(450_000_000L)
                assertEquals(scale == 0f, before.contentEquals(during), "motion scale $scale")
                scene.encodedFrame(2_500_000_000L)
                assertTrue(before.contentEquals(scene.encodedFrame(2_516_000_000L)))
            } finally {
                scene.close()
            }
        }
    }

    @Test
    fun celebrationExampleDrawsAndResets() = screen {
        show(Render.example("Celebration-1"))
        repeat(5) { click("Add a point") }
        assertTrue("Score: 5 of 5" in texts(), texts().toString())
        frames(20)
        click("Reset")
        assertTrue("Score: 0 of 5" in texts())
        assertEquals(emptyList(), lastErrors)
    }
}
