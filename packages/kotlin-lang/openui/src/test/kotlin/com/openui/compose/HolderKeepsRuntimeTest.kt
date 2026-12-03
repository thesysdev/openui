package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.CompletableDeferred
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The message's runtime (query results, mutation results, a plan waiting on a mutation) lives with its
 * [OpenUIStateHolder] while the holder is kept: a view that leaves (a lazy list scrolled it away) and
 * comes back with the same holder fetches nothing again and keeps the mutation's result. A new holder
 * starts fresh (react-lang remounting a Renderer), and a message whose holder is gone stops its plans.
 */
class HolderKeepsRuntimeTest {
    private val program = """
        root = Stack([t, b])
        acc = Query("get_account", {}, {plan: "unknown"})
        m = Mutation("save", {})
        t = TextContent("Plan: " + acc.plan + " m=" + m.status)
        b = Button("Go", Action([@Run(m), @ToAssistant("done")]))
    """.trimIndent()

    private class Tools {
        var queries = 0
        var saves = 0
        var gate: CompletableDeferred<Unit>? = null
        val provider = OpenUIToolProvider { name, _ ->
            if (name == "save") { saves++; gate?.await(); OpenUIObject.EMPTY }
            else { queries++; OpenUIObject.of("plan" to OpenUIValue.of("pro")) }
        }
    }

    /** A chat with one message; [shown] adds and removes its view, as a lazy list does. */
    private inner class Chat(holder: @Composable () -> OpenUIStateHolder?, val tools: Tools = Tools()) : AutoCloseable {
        var shown by mutableStateOf(true)
        val actions = ArrayList<OpenUIActionEvent>()
        private val scene = ImageComposeScene(780, 600, Density(2f)) {
            NoBrowser {
                val h = holder()
                if (shown) OpenUIView(source = program, isStreaming = false, library = basicLibrary(), state = h ?: rememberOpenUIState(),
                    tools = tools.provider, onAction = { actions.add(it) })
            }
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
    }

    @Test
    fun aViewBackWithTheSameHolderFetchesNothingAndKeepsTheMutationResult() {
        if (!skiaAvailable) return
        Chat({ rememberOpenUIState() }).use { c ->
            c.frames()
            c.press("Go")
            assertTrue("Plan: pro m=success" in c.texts(), c.texts().toString())
            assertEquals(1, c.tools.queries)
            c.shown = false; c.frames()
            c.shown = true; c.frames(1)
            assertTrue("Plan: pro m=success" in c.texts(), "the first frame back shows the results: ${c.texts()}")
            c.frames()
            assertEquals(1, c.tools.queries, "no fetch again")
            assertEquals(1, c.tools.saves)
        }
    }

    @Test
    fun aMutationThatEndsWhileTheViewIsAwayRunsTheRestOfItsPlanAndShowsItsResult() {
        if (!skiaAvailable) return
        val tools = Tools().apply { gate = CompletableDeferred() }
        Chat({ rememberOpenUIState() }, tools).use { c ->
            c.frames()
            c.press("Go")
            c.shown = false; c.frames()
            tools.gate!!.complete(Unit)
            c.frames()
            assertEquals(listOf("done"), c.actions.map { (it as OpenUIActionEvent.ContinueConversation).message }, "the plan's later step ran")
            c.shown = true; c.frames()
            assertTrue("Plan: pro m=success" in c.texts(), c.texts().toString())
            assertEquals(1, tools.queries)
        }
    }

    @Test
    fun aNewHolderStartsFresh() {
        if (!skiaAvailable) return
        // The holder is remembered next to the view, so it leaves with it (no hoisting): react-lang remounting.
        Chat({ null }).use { c ->
            c.frames()
            c.press("Go")
            assertTrue("Plan: pro m=success" in c.texts(), c.texts().toString())
            c.shown = false; c.frames()
            c.shown = true; c.frames()
            assertEquals(2, c.tools.queries, "fetched again")
            assertTrue("Plan: pro m=idle" in c.texts(), c.texts().toString())
        }
    }

    @Test
    fun aMessageWhoseHolderIsGoneStopsItsPlan() {
        if (!skiaAvailable) return
        val tools = Tools().apply { gate = CompletableDeferred() }
        Chat({ null }, tools).use { c ->
            c.frames()
            c.press("Go")
            c.shown = false; c.frames()
            tools.gate!!.complete(Unit)
            c.frames()
            assertEquals(emptyList(), c.actions, "no step runs after the message is discarded")
        }
    }

    @Test
    fun anAppHolderKeepsTheRuntimeUntilClosed() {
        if (!skiaAvailable) return
        val holder = OpenUIStateHolder()
        val tools = Tools().apply { gate = CompletableDeferred() }
        Chat({ holder }, tools).use { c ->
            c.frames()
            c.press("Go")
            c.shown = false; c.frames()
            holder.close()
            tools.gate!!.complete(Unit)
            c.frames()
            assertEquals(emptyList(), c.actions, "a closed holder's plan stops")
        }
    }
}
