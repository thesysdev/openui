package com.openui.compose

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The end of a stream is never lost (on iOS, SwiftUI onChange once dropped the last of several updates
 * in one frame, leaving the message streaming forever). `OpenUIView(source, isStreaming)` hands the
 * newest pair to its session after every recomposition, and `OpenUISession.update` applies it
 * idempotently, so bursts in one frame, the final text and the end together, and the end before
 * the final text all finish with the final text: the query runs and the button presses.
 */
class StreamEndTest {
    private fun available(): Boolean = skiaAvailable

    private val final = """
        root = Stack([t, b])
        acc = Query("get_account", {}, {plan: "unknown"})
        t = TextContent("Plan: " + acc.plan)
        b = Button("Go")
    """.trimIndent()

    private inner class Chat : AutoCloseable {
        var source by mutableStateOf("")
        var streaming by mutableStateOf(true)
        var toolCalls = 0
        val actions = ArrayList<OpenUIActionEvent>()
        private val tools = OpenUIToolProvider { _, _ -> toolCalls++; OpenUIObject.of("plan" to OpenUIValue.of("pro")) }
        private val scene = ImageComposeScene(780, 2000, Density(2f)) {
            NoBrowser { OpenUIView(source = source, isStreaming = streaming, library = basicLibrary(), tools = tools, onAction = { actions.add(it) }) }
        }
        private var t = 0L
        fun frames(n: Int = 3) = repeat(n) { t += 16_000_000; scene.render(t) }
        private fun nodes() = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
        fun texts(): List<String> = nodes().flatMap { n -> n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } }
        fun press(label: String) {
            nodes().first { it.config.getOrNull(OpenUISemantics.PressLabel) == label }.config.getOrNull(SemanticsActions.OnClick)!!.action!!.invoke()
            frames()
        }
        override fun close() = scene.close()

        fun assertEnded() {
            assertTrue(texts().any { it.contains("Plan: pro") }, "final text with the query result: ${texts()}")
            assertEquals(1, toolCalls, "the query ran once, after the end")
            press("Go")
            assertEquals(1, actions.size, "the button presses: the message is no longer streaming")
        }
    }

    @Test
    fun aBurstOfUpdatesInOneFrameThenTheEndInTheSameFrame() {
        if (!available()) return
        Chat().use { c ->
            c.frames(1)
            for (i in 1..final.length step 7) c.source = final.substring(0, i)   // many chunks, no frame between
            c.frames(1)
            for (i in final.length / 2..final.length) c.source = final.substring(0, i)
            c.streaming = false                                                  // the last chunk and the end, one frame
            c.frames()
            c.assertEnded()
        }
    }

    @Test
    fun finalTextAndEndTogether() {
        if (!available()) return
        Chat().use { c ->
            c.source = final.substring(0, 20)
            c.frames()
            c.source = final
            c.streaming = false
            c.frames()
            c.assertEnded()
        }
    }

    @Test
    fun endFirstThenTheFinalText() {
        if (!available()) return
        Chat().use { c ->
            c.source = final.substring(0, 30)
            c.frames()
            c.streaming = false                    // the end arrives before the last chunk
            c.frames()
            c.source = final
            c.frames()
            c.assertEnded()
        }
    }

    @Test
    fun endWrittenBeforeTheFinalTextInOneFrame() {
        if (!available()) return
        Chat().use { c ->
            c.source = final.substring(0, 30)
            c.frames()
            c.streaming = false
            c.source = final
            c.frames()
            c.assertEnded()
        }
    }

    @Test
    fun sessionUpdateIsIdempotentForTheNewestPair() {
        var calls = 0
        val s = OpenUISession(basicLibrary(), OpenUIToolProvider { _, _ -> calls++; OpenUIValue.NULL }, coroutineContext = kotlinx.coroutines.Dispatchers.Unconfined)
        s.update(final.substring(0, 30), true)
        s.update(final.substring(0, 30), false)         // end first
        s.update(final, false)                          // then the rest of the text
        s.update(String(final.toCharArray()), false)    // the same pair again (another String object)
        assertEquals(false, s.isStreaming)
        assertEquals(1, calls)
    }
}
