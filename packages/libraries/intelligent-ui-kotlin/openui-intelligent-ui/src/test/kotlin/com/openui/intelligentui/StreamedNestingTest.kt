package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.Test
import kotlin.test.assertEquals

/** Components nested in rows and cells draw the same streamed, at any chunk size, as given whole. */
@RunWith(RobolectricTestRunner::class)
class StreamedNestingTest {
    private fun sameStreamed(program: String, steps: List<Int>) {
        val whole = screen { show(program); texts() }
        for (step in steps) screen {
            stream(program, step)
            assertEquals(whole, texts(), "step $step")
        }
    }

    @Test
    fun aBadgeInsideTextPartsInAGridCellRow() =
        sameStreamed("root = Col([Grid([Box([Text([\"t7\", Badge(\"g8\")])], \"row\")], 3)])\n", (1..12).toList())

    @Test
    fun aCarouselInsideNestedRows() =
        sameStreamed("root = Col([Row([Row([Carousel([Badge(\"g11\")]), Text(\"t13\")])])])\n", (1..60).toList())

    @Test
    fun componentsInTableCells() =
        sameStreamed("root = Col([Row([Table([\"a\", \"b\"], [[\"ca4\", Badge(\"g5\")], [Text(\"t6\"), \"cd7\"]]), Text(\"t8\")])])\n", (1..60).toList())

    @Test
    fun componentsInTableCellsInAListItem() =
        sameStreamed("root = Col([List([ListItem(\"li1\", null, null, [Col([Table([\"a\", \"b\"], [[\"ca59\", TextArea(\"ta60\")], [Badge(\"g61\"), \"cd62\"]]), Text(\"t68\")], 3, \"center\")])])])\n", (1..60).toList())
}
