package com.openui.compose

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.compose.runtime.ReadSet
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIInternalApi
import com.openui.lang.get

/**
 * The runtime half of the typed API, as the code openui-ksp generates uses it (generated code runs
 * end to end in :openui-fixture-it): bindings, the trigger, the streaming local,
 * tools in the spec, and mutations outliving their view. Literal bindings, typed fields and missing
 * tool handlers: TypedFieldRuntimeTest.
 */
@OptIn(OpenUIInternalApi::class)
@RunWith(RobolectricTestRunner::class)
class TypedApiRuntimeTest {
    /** What openui-ksp generates for `count: OpenUIBinding<Int>`, read through a probe that keeps its context. */
    private var last: OpenUIComponentContext? = null
    private val counter = testComponent("Counter", props = listOf(OpenUIProp.number("count", bindable = true))) { ctx -> last = ctx }
    private val lib = OpenUILibrary(basicComponents + counter, "Stack")

    private fun session(program: String, streaming: Boolean = false, tools: OpenUIToolProvider? = null): OpenUISession =
        OpenUISession(lib, tools, coroutineContext = Dispatchers.Unconfined).also { it.update(program, streaming) }

    private fun node(s: OpenUISession, index: Int = 0) = (s.rootInfo!!.slots[0].second[index] as OpenUISlotItem.Child).info.node

    private fun count(s: OpenUISession, index: Int = 0): OpenUIBinding<Int> {
        val n = node(s, index)
        return OpenUIComponentContext(n, n.content, s, ReadSet())
            .binding("count", 0, { v -> v.numberOrNull()?.toInt() }, { x -> OpenUIValue.of(x.toDouble()) })
    }

    @Test
    fun aBindingReadsAndWritesTheVariableTheModelPassed() {
        val s = session("\$n = 2\nroot = Stack([Counter(\$n)])")
        val b = count(s)
        assertEquals(2, b.value)
        b.value = 5
        assertEquals("""{"${'$'}n":5}""", s.state.toJson())
        assertEquals(5, count(s).value)
    }

    @Test
    fun anUndefinedVariableIsTheEmptyValue() {
        // A $var the program does not declare yet (streaming): the type's empty value, like react's undefined.
        val s = session("root = Stack([Counter(\$later)])", streaming = true)
        assertEquals(0, count(s).value)
    }

    @Test
    fun writesLandWhileStreaming() {
        // react-lang: a write during streaming is accepted (controls are disabled; a programmatic write still lands).
        val s = session("\$n = 2\nroot = Stack([Counter(\$n), Counter(1)])", streaming = true)
        count(s).value = 9
        count(s, 1).value = 7
        assertEquals(9, count(s).value)
        assertEquals(7, count(s, 1).value)
    }

    @Test
    fun aPreviewBindingIsLocalState() {
        val b = OpenUIBinding.preview(3)
        b.value += 1
        assertEquals(4, b.value)
    }

    @Test
    fun theTriggerSendsTheLabelOrRunsThePlanWithIt() {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([a, b])\na = Button(\"Plain\")\nb = Button(\"Run\", Action([@ToAssistant(\"ran\")]))", false)
        val plain = node(s, 0)
        val run = node(s, 1)
        val ctxA = OpenUIComponentContext(plain, plain.content, s, ReadSet())
        val ctxB = OpenUIComponentContext(run, run.content, s, ReadSet())
        ctxA.trigger("Send this", null, true)
        ctxB.trigger("Pressed", ctxB.actionPlan("action"), validateForm = false)
        assertEquals(listOf("Send this", "ran"), events.map { (it as OpenUIActionEvent.ContinueConversation).message })
    }

    @Test
    fun outsideAMessageTheTriggerRunsThePreviewHandler() {
        var ran = 0
        // Once, from an effect: on Android the first composition can run again (window state arriving).
        val scene = TestScene(100, 100, Density(1f)) {
            val trigger = LocalOpenUITrigger.current
            LaunchedEffect(Unit) { trigger("x", OpenUIActionPlan.preview { ran++ }, true) }
        }
        try { scene.render(16_000_000) } finally { scene.close() }
        assertEquals(1, ran)
    }

    @Test
    fun theTriggerValidatesTheEnclosingFormFirst() {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([Form(\"f\", Buttons([Button(\"Go\")]), [FormControl(\"Name\", Input(\"who\", \"\", \"text\", {required: true}))])])", false)
        // Composed, so the Input registers with its form.
        val scene = TestScene(400, 400, Density(1f)) { OpenUIView(s) }
        try {
            scene.render(16_000_000)
            val form = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
            val go = ((form.slots.first { it.first == "buttons" }.second[0] as OpenUISlotItem.Child).info.slots[0].second[0] as OpenUISlotItem.Child).info.node
            val ctx = OpenUIComponentContext(go, go.content, s, ReadSet())
            ctx.trigger("Go", null, true)
            assertTrue(events.isEmpty(), "the required field fails: nothing is sent")
            ctx.trigger("Go", null, validateForm = false)
            assertEquals("Go", (events.single() as OpenUIActionEvent.ContinueConversation).message)
        } finally { scene.close() }
    }

    @Test
    fun theSpecCarriesTheToolsAsLangCoreToolSpecs() {
        val withTools = OpenUILibrary(root = counter, components = listOf(counter), tools = listOf(TestSearchTool, TestPingTool))
        val spec = OpenUIValue.fromJson(withTools.specJson) as OpenUIObject
        // Inline schemas as MCP writes them (no additionalProperties); optional = absent from `required` (nullable or defaulted); no result: `{}`.
        assertEquals(
            """[{"name":"search_flights","description":"Search flights.","inputSchema":{"type":"object","properties":{"from":{"type":"string"},"date":{"type":"string"},"seats":{"default":1,"type":"number"}},"required":["from"]},""" +
                """"outputSchema":{"type":"array","items":{"type":"string"}}},""" +
                """{"name":"ping","inputSchema":{"type":"object","properties":{}},"outputSchema":{}}]""",
            spec["tools"]!!.toJson(),
        )
        assertEquals("tools", spec.keys.last(), "after the schema")
        // A library without tools writes none (react-lang toSpec).
        assertNull(OpenUIValue.fromJson(lib.specJson)["tools"])
    }

    @Test
    fun aToolListedTwiceFailsTheLibraryNamingTheGeneratedValue() {
        // The same tool twice, or a tool the base library has: the message names the value to list once.
        val twice = assertFailsWith<OpenUILibraryException> { OpenUILibrary(root = counter, components = listOf(counter), tools = listOf(TestPingTool, TestPingTool)) }
        assertTrue("`TestPingTool`" in twice.message!!, twice.message)
        val again = assertFailsWith<OpenUILibraryException> {
            OpenUILibrary(root = counter, components = listOf(counter), tools = listOf(TestPingTool)).extend(tools = listOf(TestPingTool))
        }
        assertTrue("`TestPingTool`" in again.message!!, again.message)
    }

    @Test
    fun typedToolHandlersDecodeTheirArgumentsAndEncodeTheirResult() = runBlocking {
        val tools = openUITools {
            on(TestSearchTool) { args -> listOf("${args.from}-${args.seats}") }
            on(TestPingTool) { }
        }
        assertEquals(setOf("search_flights", "ping"), tools.names)
        assertEquals("""["BLR-1"]""", tools.call("search_flights", OpenUIValue.fromJson("""{"from":"BLR"}""")).toJson())
        assertEquals("null", tools.call("ping", OpenUIObject.Empty).toJson())
        assertFailsWith<IllegalArgumentException> { tools.call("search_flights", OpenUIObject.Empty) }
        Unit
    }

    @Test
    fun aMutationsToolCallRunsOnWhenTheViewGoesAway() {
        val held = CompletableDeferred<Unit>()
        var finished = false
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> held.await(); finished = true; OpenUIObject.Empty },
            coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([save])\nm = Mutation(\"save\", {})\nsave = Button(\"Save\", Action([@Run(m), @ToAssistant(\"Saved\")]))", false)
        val button = node(s)
        OpenUIComponentContext(button, button.content, s, ReadSet()).actionPlan("action")!!()
        s.deactivate()
        held.complete(Unit)
        assertTrue(finished, "the tool call was not cancelled")
        assertEquals(emptyList(), events, "the rest of the plan stops with the view")
    }

    @Test
    fun theStreamingLocalFollowsTheMessage() {
        val seen = ArrayList<Boolean>()
        val probe = testComponent("Probe", props = emptyList()) { _ -> seen.add(LocalOpenUIIsStreaming.current) }
        val l = OpenUILibrary(basicComponents + probe, "Stack")
        val streaming = mutableStateOf(true)
        val scene = TestScene(300, 300, Density(1f)) { OpenUIView("root = Stack([Probe()])", streaming.value, l) }
        try {
            scene.render(16_000_000)
            streaming.value = false
            // The view hands the new flag to its session after the frame; the next frame provides it.
            scene.render(32_000_000)
            scene.render(48_000_000)
            assertEquals(true, seen.first())
            assertEquals(false, seen.last())
        } finally { scene.close() }
    }

    /**
     * LocalOpenUIQuery is react-lang `useRendererQuery()`. Each expected line is the last state react-lang
     * 1.3 rendered in that phase of the same scenario under jsdom (a probe component calling
     * `useRendererQuery()`, a tool that fails once, then answers), as Swift's `\.openUIQuery` test.
     */
    @Test
    fun theQueryLocalIsReactLangsUseRendererQuery() {
        val seen = ArrayList<String>()
        var retry: () -> Unit = {}
        val probe = testComponent("QueryProbe", props = listOf(OpenUIProp.any("value"))) { ctx ->
            val q = LocalOpenUIQuery.current
            retry = q::retry
            val errors = q.errors.joinToString(",", "[", "]") { OpenUIValue.of(it.message).toJson() }
            val line = "loading=${q.isLoading} retrying=${q.isRetrying} errors=$errors value=${ctx.value("value").toJson()}"
            if (seen.lastOrNull() != line) seen.add(line)
        }
        val l = OpenUILibrary(basicComponents + probe, "Stack")
        val answers = List(3) { CompletableDeferred<OpenUIValue>() }
        var calls = 0
        val s = OpenUISession(l, OpenUIToolProvider { _, _ -> answers[calls++].await() }, coroutineContext = Dispatchers.Unconfined)
        val source = "root = Stack([p])\nq = Query(\"t\", {}, 0)\np = QueryProbe(q)\n"
        s.update(source, true)
        val scene = TestScene(300, 300, Density(1f)) { OpenUIView(s) }
        var t = 0L
        fun frames() = repeat(3) { t += 16_000_000; scene.render(t) }
        try {
            frames()
            // Streaming: nothing fetches, and retry does nothing.
            assertEquals("loading=false retrying=false errors=[] value=null", seen.last())
            retry()
            frames()
            assertEquals("loading=false retrying=false errors=[] value=null", seen.last())
            assertEquals(0, calls)
            s.update(source, false)
            frames()
            assertTrue("loading=true retrying=false errors=[] value=0" in seen, "the first fetch: $seen")
            answers[0].completeExceptionally(IllegalStateException("boom"))
            frames()
            assertEquals("""loading=false retrying=false errors=["Query \"t\" failed: boom"] value=0""", seen.last())
            retry()
            frames()
            assertEquals("""loading=true retrying=true errors=["Query \"t\" failed: boom"] value=0""", seen.last())
            answers[1].complete(OpenUIValue.of(2.0))
            frames()
            assertEquals("loading=false retrying=false errors=[] value=2", seen.last())
            // Nothing failed: retry does nothing (react-lang's retry calls `invalidate([])` here, which
            // refetches every query; Swift returns early too).
            retry()
            frames()
            assertEquals("loading=false retrying=false errors=[] value=2", seen.last())
            assertEquals(2, calls)
        } finally { scene.close(); s.deactivate() }
    }

    @Test
    fun theQueryLocalOutsideAMessageIsIdle() {
        var q: OpenUIQueryState? = null
        val scene = TestScene(100, 100, Density(1f)) { q = LocalOpenUIQuery.current }
        try {
            scene.render(16_000_000)
            assertEquals(false, q?.isLoading)
            assertEquals(emptyList(), q?.errors)
            q?.retry()
        } finally { scene.close() }
    }

    @Test
    fun theQueryLoadingLocalIsReactLangsUseIsQueryLoading() {
        val seen = ArrayList<Boolean>()
        val probe = testComponent("Probe", props = emptyList()) { _ -> seen.add(LocalOpenUIQueryLoading.current) }
        val l = OpenUILibrary(basicComponents + probe, "Stack")
        var answer = CompletableDeferred<OpenUIValue>()
        val s = OpenUISession(l, OpenUIToolProvider { _, _ -> answer.await() }, coroutineContext = Dispatchers.Unconfined)
        s.update("root = Stack([Probe()])\n\$v = \"a\"\nq = Query(\"load\", {v: \$v}, {n: 0})", false)
        val scene = TestScene(300, 300, Density(1f)) { OpenUIView(s) }
        try {
            scene.render(16_000_000)
            assertTrue(s.query.isLoading)
            assertEquals(true, seen.last(), "the first fetch runs")
            answer.complete(OpenUIObject.of("n" to OpenUIValue.of(1.0)))
            scene.render(32_000_000)
            assertEquals(false, seen.last(), "the first result arrived")
            // A changed argument refetches a query that has data: loading too (react-lang useIsQueryLoading).
            answer = CompletableDeferred()
            s.writeState("\$v", OpenUIValue.of("b"))
            scene.render(48_000_000)
            assertTrue(s.query.isLoading)
            assertEquals(true, seen.last(), "a refetch is loading")
            answer.complete(OpenUIObject.Empty)
            scene.render(64_000_000)
            assertEquals(false, seen.last(), "the refetch arrived")
        } finally { scene.close(); s.deactivate() }
    }

    @Test
    fun openUIChildrenDrawsEveryChildInOrder() {
        val children = OpenUIChildren.preview({ BasicText("one") }, { BasicText("two") })
        assertEquals(2, children.size)
        val scene = TestScene(300, 300, Density(1f)) { CompositionLocalProvider { children() } }
        try {
            scene.render(16_000_000)
            val texts = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
            assertEquals(listOf("one", "two"), texts)
        } finally { scene.close() }
    }

    @Test
    fun toolHandlersByNameAnswerAndOthersAreNotFound() = runBlocking {
        val tools = openUITools { tool("ping") { mapOf("ok" to true) } }
        assertEquals(setOf("ping"), tools.names)
        assertEquals("""{"ok":true}""", tools.call("ping", OpenUIObject.Empty).toJson())
        assertFailsWith<OpenUIToolNotFoundException> { tools.call("pong", OpenUIObject.Empty) }
        Unit
    }
}
