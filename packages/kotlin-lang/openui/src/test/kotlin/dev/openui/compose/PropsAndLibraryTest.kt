package dev.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import dev.openui.compose.runtime.ReadSet
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Props and libraries: defaults when absent, per-prop descriptions,
 * type-mismatch errors, required props never drawn missing, the public action constructor,
 * `library.extend(listOf(component))`, the tools DSL, @OpenUrl only through onAction, the Material accent.
 */
class PropsAndLibraryTest {
    private fun available(): Boolean = skiaAvailable

    /** What the generated entry of `fun Gauge(value: Double, max: Double = 10.0, label: String? = null)` does. */
    private val drawn = ArrayList<String>()
    private val gauge = testComponent(
        "Gauge",
        description = "A gauge.",
        props = listOf(
            OpenUIProp.number("value", required = true, description = "How full it is."),
            OpenUIProp.number("max", required = true, default = 10.0),
            OpenUIProp.string("label"),
            OpenUIProp.number("step", default = 2.0),
        ),
    ) { ctx ->
        val value = ctx.number("value") ?: run { ctx.drawsNothing(); return@testComponent }
        val max = ctx.number("max") ?: 10.0
        val label = ctx.string("label")
        val step = ctx.number("step")
        drawn.add("$value/$max/$label/$step")
        BasicText("gauge $value of $max")
    }
    private val lib = basicLibrary().extend(listOf(gauge))

    private class Run(lib: OpenUILibrary, program: String, streaming: Boolean = false) {
        val actions = ArrayList<OpenUIActionEvent>()
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { actions.add(it) }, onError = { errors = it })
        init {
            s.append(program)
            if (!streaming) s.finish()
        }
        fun ctx(vararg path: Int): OpenUIComponentContext {
            var info = s.rootInfo!!
            for (i in path) info = (info.slots.first().second[i] as OpenUIEntry.Child).info
            return info.node.let { OpenUIComponentContext(it, it.content, s, ReadSet()) }
        }
    }

    // ---- defaults when absent (iOS parity) ----

    @Test
    fun anAbsentPropReadsItsDeclaredDefault() {
        val r = Run(lib, "root = Stack([Gauge(3), Gauge(3, 4, \"x\", 5), Gauge(3, 4, null, null)])")
        // `step` is optional with a default: lang-core does not fill it; the context does.
        assertEquals(2.0, r.ctx(0).number("step"))
        assertEquals(10.0, r.ctx(0).number("max"), "a required prop with a default is filled by lang-core")
        assertNull(r.ctx(0).string("label"))
        assertEquals(5.0, r.ctx(1).number("step"))
        assertTrue(r.ctx(2).value("step").isNull, "an explicit null stays null")
        assertFalse(r.ctx(0).has("step"), "has() still tells the model left it out")
    }

    @Test
    fun propDescriptionsReachTheSchemaNotThePrompt() {
        val spec = OpenUIValue.fromJson(lib.specJson)
        val value = spec["schema"]!!["\$defs"]!!["Gauge"]!!["properties"]!!["value"]!!
        assertEquals("""{"type":"number","description":"How full it is."}""", value.toJson())
        val max = spec["schema"]!!["\$defs"]!!["Gauge"]!!["properties"]!!["max"]!!
        assertEquals("""{"default":10,"type":"number"}""", max.toJson())
        assertEquals("Gauge(value: number, max?: number, label?: string, step?: number)", spec["components"]!!["Gauge"]!!["signature"]!!.toJsString())
    }

    // ---- required props, type mismatches (needs a composition) ----

    private class Scene(lib: OpenUILibrary, val wrap: @Composable (@Composable () -> Unit) -> Unit = { it() }) : AutoCloseable {
        val actions = ArrayList<OpenUIActionEvent>()
        var errors: List<OpenUIError> = emptyList()
        val rendered = ArrayList<OpenUINodeInfo>()
        val observer = object : OpenUIRenderObserver {
            override fun didRender(node: OpenUINodeInfo) { rendered.add(node) }
            override fun didMount(node: OpenUINodeInfo) {}
            override fun didUnmount(node: OpenUINodeInfo) {}
        }
        val session = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { actions.add(it) }, onError = { errors = it })
        val scene = ImageComposeScene(780, 2000, Density(2f)) {
            CompositionLocalProvider(LocalOpenUIRenderObserver provides observer) {
                NoBrowser { Box(Modifier.width(390.dp)) { wrap { OpenUIView(session) } } }
            }
        }
        private var t = 0L
        fun frames(n: Int = 3) = repeat(n) { t += 16_000_000; scene.render(t) }
        fun show(program: String, finish: Boolean = true) { session.append(program); if (finish) session.finish(); frames() }
        fun click(label: String) {
            val n = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
                .first { it.config.getOrNull(OpenUISemantics.PressLabel) == label }
            n.config.getOrNull(SemanticsActions.OnClick)!!.action!!.invoke()
            frames()
        }
        override fun close() = scene.close()
    }

    @Test
    fun aMissingRequiredPropIsNeverDrawn() {
        if (!available()) return
        drawn.clear()
        Scene(lib).use { s ->
            // A literal missing required prop: lang-core drops the element (missing-required).
            // A runtime value that is not there yet (a query still loading): the entry draws nothing.
            s.show("root = Stack([Gauge(), Gauge(q.v), Gauge(7)])\nq = Query(\"none\", {}, {})", finish = false)
            assertEquals(listOf("7.0/10.0/null/2.0"), drawn.distinct(), "only the complete Gauge draws")
            assertTrue(s.errors.isEmpty(), "nothing is reported while streaming")
            s.session.finish(); s.frames()
            assertEquals(listOf("7.0/10.0/null/2.0"), drawn.distinct())
            assertTrue(s.errors.any { it.code.wire == "missing-required" }, s.errors.toString())
            assertTrue(s.errors.none { it.code.wire == "type-mismatch" }, "an absent value is not a mismatch")
            val gauges = s.rendered.filter { it.typeName == "Gauge" }.distinctBy { it.id }
            assertEquals(2, gauges.size, "Gauge() never becomes a node")
            assertTrue(gauges.any { it.drawsNothing }, "Gauge(q.v) declares it draws nothing")
        }
    }

    @Test
    fun aRuntimeValueOfTheWrongTypeIsNotReported() {
        if (!available()) return
        drawn.clear()
        Scene(lib).use { s ->
            s.show("\$v = \"four\"\nroot = Stack([Gauge(\$v), Gauge(1, 2, \$v), Gauge(1, \$v)])", finish = false)
            s.session.finish(); s.frames()
            // react-lang checks types at parse time only: a `$variable` of the wrong type is not reported.
            assertTrue(s.errors.none { it.code.wire == "type-mismatch" }, s.errors.toString())
            // Gauge($v) is not drawn; Gauge(1, $v) draws with max's default.
            assertTrue(drawn.contains("1.0/10.0/null/2.0"), drawn.toString())
            assertTrue(drawn.none { it.startsWith("four") })
        }
    }

    // ---- actions built in code ----

    @Test
    fun actionsBuiltInCodeRunLikeTheModelsOwn() {
        val r = Run(lib, "root = Stack([Gauge(1)])")
        r.s.actions.press(r.ctx(0).node, "Ask", OpenUIActionPlan.toAssistant("Tell me \"more\"", context = "id 4"), false, true)
        val e = r.actions.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Tell me \"more\"", e.message)
        assertEquals("id 4", e.context?.stringOrNull())
        r.s.actions.press(r.ctx(0).node, "Open", OpenUIActionPlan.openUrl("https://example.com/a?b=1"), false, true)
        assertEquals("https://example.com/a?b=1", (r.actions[1] as OpenUIActionEvent.OpenUrl).url)
        assertEquals(OpenUIActionPlan.toAssistant("x"), OpenUIActionPlan.toAssistant("x"), "plans compare by value")
    }

    // ---- library.extend(listOf(component)) ----

    @Test
    fun extendAddsComponentsAndThrowsOnAnExistingName() {
        assertNotNull(lib.component("Gauge"))
        assertNotNull(lib.component("Stack"))
        val other = testComponent("Other", props = listOf(OpenUIProp.string("a"))) {}
        val both = basicLibrary().extend(listOf(gauge, other))
        assertEquals(listOf("Gauge", "Other"), both.componentNames.takeLast(2))
        assertEquals(basicLibrary().root, both.root, "the root stays the base library's")
        // react-lang `add`: a component of the same name is a mistake, not a replacement.
        val e = assertFailsWith<OpenUILibraryException> { basicLibrary().extend(listOf(basicComponents.first())) }
        assertTrue(basicComponents.first().name in e.message!!, e.message)
    }

    // ---- tools ----

    @Test
    fun untypedToolsTakeAndReturnKotlinValues() = runBlocking {
        val tools = openUITools {
            tool("weather") { args -> mapOf("city" to args["city"]?.stringOrNull(), "temps" to listOf(1, 2.5, null), "ok" to true) }
            tool("same") { args -> args }
        }
        val out = tools.call("weather", OpenUIObject.of("city" to OpenUIValue.of("Paris")))
        assertEquals("""{"city":"Paris","temps":[1,2.5,null],"ok":true}""", out.toJson())
        assertEquals("""{"a":1}""", tools.call("same", OpenUIValue.fromJson("""{"a":1}""")).toJson())
        val missing = assertFailsWith<OpenUIToolNotFound> { tools.call("nope", OpenUIValue.NULL) }
        assertEquals(listOf("same", "weather"), missing.available)
        assertFailsWith<IllegalArgumentException> { OpenUIValue.from(Any()) }
    }

    // ---- links ----

    private val link = testComponent("Link", props = listOf(OpenUIProp.string("label", required = true), OpenUIProp.action("action"))) { ctx ->
        val label = ctx.string("label") ?: return@testComponent
        OpenUIComponentBody(ctx) {
            val trigger = LocalOpenUITrigger.current
            val plan = ctx.actionPlan("action")
            BasicText(label, Modifier.testPress(label) { trigger(label, plan, false) })
        }
    }

    @Test
    fun anUnknownStepIsSkippedAndThePlanGoesOn() {
        if (!available()) return
        Scene(basicLibrary().extend(listOf(link))).use { s ->
            s.show("root = Stack([a])\na = Link(\"Go\", Action([{type: \"nope\"}, @ToAssistant(\"after\")]))")
            s.click("Go")
            assertEquals(listOf("after"), s.actions.map { (it as OpenUIActionEvent.ContinueConversation).message }, "react-lang: no default branch")
            assertTrue(s.errors.isEmpty(), s.errors.toString())
        }
    }

    @Test
    fun aLiteralOfTheWrongTypeIsReportedOnce() {
        if (!available()) return
        Scene(lib).use { s ->
            s.show("root = Stack([Gauge(1, \"ten\")])")
            val mism = s.errors.filter { it.code.wire == "type-mismatch" }
            assertEquals(1, mism.size, "the parser's report only: " + mism)
        }
    }

    @Test
    fun theRendererOpensNoLinkItself() {
        if (!available()) return
        val opened = ArrayList<String>()
        val handler = object : UriHandler { override fun openUri(uri: String) { opened.add(uri) } }
        Scene(basicLibrary().extend(listOf(link)), wrap = { content -> CompositionLocalProvider(LocalUriHandler provides handler) { content() } }).use { s ->
            s.show("root = Stack([a])\na = Link(\"Docs\", Action([@OpenUrl(\"https://example.com/docs\")]))")
            s.click("Docs")
            assertEquals(emptyList(), opened, "react-lang: @OpenUrl only reaches onAction")
            assertEquals(listOf("https://example.com/docs"), s.actions.map { (it as OpenUIActionEvent.OpenUrl).url })
        }
    }
}
