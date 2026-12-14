package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** A program drawn through the public OpenUIView with this library. */
@RunWith(RobolectricTestRunner::class)
class SmokeTest {
    @Test
    fun aColOfTitlesDraws() = screen {
        show("root = Col([Title(\"Hello\", \"lg\"), Title(\"World\")])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue(texts().containsAll(listOf("Hello", "World")), texts().toString())
    }
}
