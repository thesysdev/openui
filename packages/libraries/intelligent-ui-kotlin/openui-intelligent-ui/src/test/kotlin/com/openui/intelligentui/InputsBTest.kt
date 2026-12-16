package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import java.time.LocalDate
import java.time.YearMonth
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class InputsBTest {
    @Test
    fun selectOpensAndWritesOptionValue() = screen {
        show("""
            root = Col([Select(${'$'}city, ["Porto", {value: "lis", label: "Lisbon"}], "City"), "Selected: " + ${'$'}city])
            ${'$'}city = ""
        """.trimIndent())
        assertTrue("Choose…" in texts())
        click("City")
        click("Lisbon")
        assertTrue("Lisbon" in texts())
        assertTrue("Selected: lis" in texts())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
    }

    @Test
    fun selectKeyboardMovesFocusAndCommits() = screen {
        show("""root = Col([Select("Porto", ["Porto", "Lisbon"], "City")])""")
        click("City")
        assertTrue("Porto" in texts())
        pressKey(Key.DirectionDown)
        pressKey(Key.Enter)
        assertTrue("Lisbon" in texts())
        assertFalse("Porto" in texts())
        pressKey(Key.DirectionDown)
        assertTrue("Porto" in texts())
        pressKey(Key.Escape)
        assertFalse("Porto" in texts())
    }

    @Test
    fun segmentsExposeSelectionAndUpdateBinding() = screen {
        show("""
            root = Col([SegmentedControl(${'$'}size, ["Small", "Large"], true), "Size: " + ${'$'}size])
            ${'$'}size = "Small"
        """.trimIndent())
        click("Large")
        assertTrue("Size: Large" in texts())
        val selected = nodes(true).single { text(it) == "Large" }
        assertEquals(true, prop(selected, SemanticsProperties.Selected))
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
    }

    @Test
    fun sliderSnapsAccessibilityAndPointerInput() = screen {
        show("""
            root = Col([Slider(${'$'}tip, 0, 100, 5, null, "%"), "Tip: " + ${'$'}tip])
            ${'$'}tip = 15
        """.trimIndent())
        val track = nodes().single { it.config.contains(SemanticsActions.SetProgress) }
        assertEquals(15f, prop(track, SemanticsProperties.ProgressBarRangeInfo)?.current)
        assertEquals(true, track.config[SemanticsActions.SetProgress].action?.invoke(48f))
        frames()
        assertTrue("50%" in texts())
        val y = track.boundsInRoot.center.y / 2
        tap(Offset(360f, y))
        assertTrue("95%" in texts(), texts().toString())
        pressKey(Key.DirectionLeft)
        assertTrue("90%" in texts(), texts().toString())
        drag(Offset(360f, y), Offset(12f, y))
        assertTrue("0%" in texts(), texts().toString())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
    }

    @Test
    fun sliderUsesDecimalStepsAndStaysWithinRange() {
        val range = SliderRange(0.1, 0.95, 0.2)
        assertEquals(0.3, range.snap(0.35))
        assertEquals(0.9, range.at(1.0))
        assertEquals(0.5, range.move(0.35, true))
        assertEquals(0.3, range.move(0.35, false))
    }

    @Test
    fun datePickerNavigatesBoundedMonthsAndStoresCivilDate() = screen {
        show("""
            root = Col([DatePicker(${'$'}day, "Check-in", "2024-02-28", "2024-03-02"), "Date: " + ${'$'}day])
            ${'$'}day = "2024-02-29"
        """.trimIndent())
        click("Check-in")
        assertTrue("February 2024" in texts())
        val unavailable = nodes(true).single { description(it) == "Tuesday, February 27, 2024" }
        assertTrue(unavailable.config.contains(SemanticsProperties.Disabled))
        click("Next month")
        assertTrue("March 2024" in texts())
        click("Saturday, March 2, 2024")
        assertTrue("Mar 2, 2024" in texts())
        assertTrue("Date: 2024-03-02" in texts())
        assertFalse("March 2024" in texts())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
    }

    @Test
    fun calendarBuildsLeapMonthAndClampsInitialMonth() {
        assertNull(parseCivilDate("2026-02-29"))
        assertNull(parseCivilDate("2024-2-29"))
        assertEquals(LocalDate.of(2024, 2, 29), parseCivilDate("2024-02-29"))
        val month = YearMonth.of(2024, 2)
        val rows = calendarWeeks(month)
        assertEquals(5, rows.size)
        assertEquals(4, rows.first().takeWhile { it == null }.size)
        assertEquals(29, rows.flatten().filterNotNull().size)
        val bounds = CalendarBounds("2024-02-28", "2024-03-02")
        assertEquals(month, bounds.initialMonth(LocalDate.of(2023, 1, 1)))
        assertFalse(bounds.allows(month.minusMonths(1)))
        assertTrue(bounds.allows(month.plusMonths(1)))
        assertFalse(bounds.allows(LocalDate.of(2024, 3, 3)))
    }

    @Test
    fun timerPausesResumesCompletesAndResetsBinding() = screen {
        show("""
            root = Col([Timer(${'$'}left, "Tea"), "Left: " + ${'$'}left])
            ${'$'}left = 2
        """.trimIndent())
        click("Start")
        frames(63)
        assertTrue("Left: 1" in texts(), texts().toString())
        click("Pause")
        frames(65)
        assertTrue("Left: 1" in texts())
        click("Resume")
        frames(63)
        assertTrue("Left: 0" in texts())
        click("Reset")
        assertTrue("Left: 2" in texts())
        assertTrue(lastErrors.isEmpty(), lastErrors.toString())
    }

    @Test
    fun timerFormatsHoursAndWholeSeconds() {
        assertEquals("0:00", timerClock(-1.0))
        assertEquals("1:05", timerClock(65.9))
        assertEquals("1:01:01", timerClock(3661.0))
    }

    @Test
    fun requiredDateAndSelectParticipateInFormSubmission() {
        Screen().use {
            with(it) {
                show("""
                    root = Col([Form([city, day, Button("Submit")])])
                    city = Select("", ["Porto"], "City", null, {required: true})
                    day = DatePicker("", "Check-in", "2024-02-29", "2024-02-29", {required: true})
                """.trimIndent())
                assertTrue(lastErrors.isEmpty(), lastErrors.toString())
                click("Submit")
                assertTrue(actions.isEmpty())
                click("City")
                click("Porto")
                click("Check-in")
                click("Thursday, February 29, 2024")
                click("Submit")
                val state = actions.single().formState?.toJson().orEmpty()
                assertTrue(state.contains("Porto") && state.contains("2024-02-29"), state)
            }
        }
    }

    @Test
    fun everyAssignedGalleryExampleDraws() {
        val examples = mapOf(
            "Select-1" to "Choose a city",
            "SegmentedControl-1" to "Medium",
            "Slider-1" to "15%",
            "DatePicker-1" to "Jun 12, 2026",
            "Timer-1" to "0:30",
        )
        for ((example, expected) in examples) {
            Screen().use {
                it.show(Render.example(example))
                assertTrue(it.lastErrors.isEmpty(), "$example: ${it.lastErrors}")
                assertTrue(expected in it.texts(), "$example: ${it.texts()}")
            }
        }
    }
}

private fun Screen.pressKey(key: Key) {
    scene.sendKeyEvent(key, down = true)
    scene.sendKeyEvent(key, down = false)
    frames()
}
