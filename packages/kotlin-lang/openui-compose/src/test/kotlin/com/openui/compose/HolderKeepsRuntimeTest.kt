package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.CompletableDeferred
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject

/**
 * The message's runtime (query results, mutation results, a plan waiting on a mutation) lives with its
 * [OpenUIState] while the holder is kept: a view that leaves (a lazy list scrolled it away) and
 * comes back with the same holder fetches nothing again and keeps the mutation's result. A new holder
 * starts fresh (react-lang remounting a Renderer), and a message whose holder is gone stops its plans.
 */
@RunWith(RobolectricTestRunner::class)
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
            if (name == "save") { saves++; gate?.await(); OpenUIObject.Empty }
            else { queries++; OpenUIObject.of("plan" to OpenUIValue.of("pro")) }
        }
    }

    /** A chat with one message; [shown] adds and removes its view, as a lazy list does. */
    private inner class Chat(
        holder: @Composable () -> OpenUIState?,
        val tools: Tools = Tools(),
        initialSource: String = program,
        onStateUpdate: (OpenUIStateSnapshot) -> Unit = {},
    ) : AutoCloseable {
        var shown by mutableStateOf(true)
        var source by mutableStateOf(initialSource)
        val actions = ArrayList<OpenUIActionEvent>()
        private val scene = TestScene(780, 600, Density(2f)) {
            NoBrowser {
                val h = holder()
                if (shown) OpenUIView(source = source, isStreaming = false, library = basicLibrary(), state = h ?: rememberOpenUIState(),
                    tools = tools.provider, onAction = { actions.add(it) }, onStateUpdate = onStateUpdate)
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
        val holder = OpenUIState()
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

    /**
     * QA 60: the README's two patterns together (the holder hoisted above the list, and every change saved
     * back as `saved`): a change the plan makes while the message is away does not replace the holder, so
     * the plan goes on.
     */
    @Test
    fun savingStateBackWhileTheViewIsAwayKeepsThePlanRunning() {
        val source = """
            ${'$'}x = "start"
            root = Stack([t, b])
            m = Mutation("save", {})
            m2 = Mutation("save2", {})
            t = TextContent("x=" + ${'$'}x + " m=" + m.status + " m2=" + m2.status)
            b = Button("Go", Action([@Run(m), @Set(${'$'}x, "done"), @Run(m2), @ToAssistant("all done")]))
        """.trimIndent()
        val tools = Tools().apply { gate = CompletableDeferred() }
        var saved by mutableStateOf<String?>(null)
        var holder: OpenUIState? = null
        Chat({ rememberOpenUIState(saved).also { holder = it } }, tools, source, onStateUpdate = { saved = holder!!.toJson() }).use { c ->
            c.frames()
            c.press("Go")
            c.shown = false; c.frames()
            val before = holder
            tools.gate!!.complete(Unit)
            c.frames()
            assertEquals("""{"${'$'}x":"done"}""", saved)
            assertTrue(holder === before, "saving the state back keeps the holder")
            assertEquals(listOf("all done"), c.actions.map { (it as OpenUIActionEvent.ContinueConversation).message }, "the plan's later steps ran")
            c.shown = true; c.frames()
            assertTrue("x=done m=success m2=success" in c.texts(), c.texts().toString())
        }
    }

    /** Swift 36: the README's "a plan stops when its message is replaced" holds here: a regenerated text ends the old plan. */
    @Test
    fun aReplacedMessageStopsItsPlan() {
        val tools = Tools().apply { gate = CompletableDeferred() }
        Chat({ rememberOpenUIState() }, tools).use { c ->
            c.frames()
            c.press("Go")
            c.source = program.replace("Plan: ", "Plan now: "); c.frames()
            tools.gate!!.complete(Unit)
            c.frames()
            assertEquals(emptyList(), c.actions, "the old plan's later step does not run")
        }
    }
}
