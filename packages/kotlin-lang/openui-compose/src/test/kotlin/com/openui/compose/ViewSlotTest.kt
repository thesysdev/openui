package com.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Density
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue

/** OpenUIView's `content` slot: react-lang Renderer's slots, `useRendererQuery()` and `Renderer.Retry`. */
@RunWith(RobolectricTestRunner::class)
class ViewSlotTest {
    @Test
    fun theSlotSeesQueryFailuresAndRetries() {
        var calls = 0
        var down = true
        val tools = OpenUIToolProvider { _, _ -> calls++; if (down) throw RuntimeException("down") else OpenUIValue.of("up") }
        var seen: OpenUIQueryState? = null
        val scene = TestScene(300, 300, Density(1f)) {
            OpenUIView("root = Stack([TextContent(\"v \" + q)])\nq = Query(\"t\", {}, \"\")", false, basicLibrary(), tools = tools) {
                seen = query
                Content()
            }
        }
        try {
            var t = 0L
            fun frames() = repeat(3) { t += 16_000_000; scene.render(t) }
            frames()
            val failed = seen!!
            assertEquals(1, calls)
            assertTrue(failed.errors.isNotEmpty(), "the failed query is in query.errors")
            assertFalse(failed.isLoading)
            down = false
            failed.retry()
            frames()
            assertEquals(2, calls, "retry fetches the failed query again")
            assertTrue(seen!!.errors.isEmpty())
            assertFalse(seen!!.isRetrying)
        } finally { scene.close() }
    }

    @Test
    fun theSlotsStackSoRetryDoesNotCoverTheMessage() {
        var first: Rect? = null
        var second: Rect? = null
        val scene = TestScene(300, 300, Density(1f)) {
            OpenUIView("root = Stack([TextContent(\"hi\")])", false, basicLibrary()) {
                Box(Modifier.size(40.dp).onGloballyPositioned { first = it.boundsInRoot() })
                Box(Modifier.size(30.dp).onGloballyPositioned { second = it.boundsInRoot() })
            }
        }
        try {
            scene.render(16_000_000)
            assertEquals(0f, first!!.top)
            assertEquals(first!!.bottom, second!!.top, "the second slot starts below the first, as react block layout does")
        } finally { scene.close() }
    }
}
