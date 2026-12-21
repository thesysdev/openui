package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.semantics.SemanticsProperties
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class TableViewTest {
    @Test
    fun tableExampleDrawsHeadersNumbersAndComponentCells() {
        Screen().use {
            it.show(Render.example("Table-1"))
            assertEquals(emptyList(), it.lastErrors.map { error -> error.message })
            assertTrue(it.texts().containsAll(listOf(
                "Fruit", "Qty", "Price", "Status", "Apples", "1.2", "In stock", "Ask at the counter",
            )), it.texts().toString())
        }
    }

    @Test
    fun tableScrollsAndAlignsNumbersWithTheirHeader() = screen(width = 210) {
        show("""root = Col([Table(["Count", "Notes"], [[1234.567, "A note too wide to fit in a narrow viewport"], [7, "short"], [null]])])""")
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue(nodes().any { prop(it, SemanticsProperties.HorizontalScrollAxisRange)?.maxValue?.invoke()?.let { max -> max > 0 } == true })
        val header = withText("Count").single().boundsInRoot
        assertEquals(header.right, withText("1,234.57").single().boundsInRoot.right, 1f)
        assertEquals(header.right, withText("7").last().boundsInRoot.right, 1f)
    }
}
