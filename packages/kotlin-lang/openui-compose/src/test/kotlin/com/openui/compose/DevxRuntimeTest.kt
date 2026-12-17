package com.openui.compose

import com.openui.compose.runtime.ReadSet
import com.openui.lang.EvaluationContext
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIErrorCode
import com.openui.lang.OpenUIException
import com.openui.lang.OpenUIFunctionImpl
import com.openui.lang.get

/** The developer API at runtime without the processor: definitions, the spec they write, handlers, plans, typed fields, state. */
class DevxRuntimeTest {
    // The parity fixture as definitions, the form openui-ksp generates.
    private val card = testComponent(
        name = "ParityCard",
        description = "A parity fixture card.",
        props = listOf(
            OpenUIProp.string("title", required = true),
            OpenUIProp.number("count", required = true, default = 3.0),
            OpenUIProp.number("ratio"),
            OpenUIProp.choice("tone", listOf("calm", "loud"), required = true),
            OpenUIProp.array("tags", OpenUIPropType.Text, required = true),
            OpenUIProp.of("meta", OpenUIPropType.Record(OpenUIPropType.Text), required = true),
            OpenUIProp.of("columns", OpenUIPropType.ArrayOf(OpenUIPropType.ObjectOf(listOf(
                OpenUIProp.of("key", OpenUIPropType.Text, required = true), OpenUIProp.of("label", OpenUIPropType.Text),
            ))), required = true),
            OpenUIProp.of("item", OpenUIPropType.Union(listOf(OpenUIPropType.Component(listOf("ParityCard")), OpenUIPropType.Text)), required = true),
            OpenUIProp.action("onTap"),
            OpenUIProp.number("level", bindable = true),
        ),
    ) {}
    private val field = testComponent(
        name = "ParityField",
        description = "A parity fixture field.",
        props = listOf(OpenUIProp.string("name", required = true), OpenUIProp.of("rules", OpenUIRules.type)),
    ) {}
    private val act = OpenUIActionDefinition("ParityAct", "A parity fixture action.", listOf(OpenUIProp.string("text", required = true))) { p ->
        p["text"]?.stringOrNull()?.let(::Act)
    }
    private val fn = OpenUIFunctionDefinition("ParityFn", "A parity fixture function.",
        listOf(OpenUIProp.number("a", required = true), OpenUIProp.string("b", required = true)), OpenUIPropType.Text,
        OpenUIFunctionImpl { args -> OpenUIValue.of("${args["a"]?.numberOrNull()}${args["b"]?.stringOrNull()}") })

    private data class Act(val text: String)

    private val parity = OpenUILibrary(components = listOf(card, field), functions = listOf(fn), actions = listOf(act))

    private fun resource(name: String) = OpenUIValue.fromJson(javaClass.getResource("/devx-runtime/$name")!!.readText())

    /** `$defs` keys sorted: zod writes them in first-use order, each runtime in its own. */
    private fun canonical(v: OpenUIValue, key: String? = null): OpenUIValue = when (v) {
        is OpenUIObject -> OpenUIObject.of(*(if (key == "\$defs") v.keys.sorted() else v.keys).map { k -> k to canonical(v[k]!!, k) }.toTypedArray())
        is OpenUIArray -> OpenUIArray(v.items.map { canonical(it) })
        else -> v
    }

    @Test
    fun theParityLibraryWritesTheExpectedSpec() {
        val spec = OpenUIValue.fromJson(parity.specJson)
        assertEquals(canonical(resource("expected.json")).toJson(), canonical(spec).toJson())
    }

    @Test
    fun intEnumsPrintAsLangCore() {
        // lang-core 1.3: a: z.union([z.literal(1), z.literal(2)])
        val c = testComponent("Card", props = listOf(OpenUIProp.of("a", OpenUIPropType.IntChoice(listOf(1, 2)), required = true))) {}
        val spec = OpenUIValue.fromJson(OpenUILibrary(components = listOf(c)).specJson)
        assertEquals("Card(a: 1 | 2)", spec["components"]!!["Card"]!!["signature"]!!.stringOrNull())
        assertEquals("""{"anyOf":[{"type":"number","const":1},{"type":"number","const":2}]}""", spec["schema"]!!["\$defs"]!!["Card"]!!["properties"]!!["a"]!!.toJson())
    }

    @Test
    fun nullablesAndLiteralsPrintAsLangCore() {
        // lang-core 1.3: v: z.number().nullable(), p: z.number().nullable().optional(), xs: z.array(z.number().nullable()),
        // s: z.union([z.boolean(), z.literal("percent")]), c: z.array(z.union([z.string(), z.literal(null)]))
        val c = testComponent("Card", props = listOf(
            OpenUIProp.of("v", OpenUIPropType.Nullable(OpenUIPropType.Number), required = true),
            OpenUIProp.of("p", OpenUIPropType.Nullable(OpenUIPropType.Number)),
            OpenUIProp.of("xs", OpenUIPropType.ArrayOf(OpenUIPropType.Nullable(OpenUIPropType.Number)), required = true),
            OpenUIProp.of("s", OpenUIPropType.Union(listOf(OpenUIPropType.Bool, OpenUIPropType.Literal(OpenUIValue.of("percent"))))),
            OpenUIProp.of("c", OpenUIPropType.ArrayOf(OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.Literal(OpenUIValue.NULL))))),
        )) {}
        val spec = OpenUIValue.fromJson(OpenUILibrary(components = listOf(c)).specJson)
        assertEquals("Card(v: number | null, p?: number | null, xs: (number | null)[], s?: boolean | \"percent\", c?: (string | null)[])", spec["components"]!!["Card"]!!["signature"]!!.stringOrNull())
        val card = spec["schema"]!!["\$defs"]!!["Card"]!!
        assertEquals("""{"anyOf":[{"type":"number"},{"type":"null"}]}""", card["properties"]!!["v"]!!.toJson())
        assertEquals("""{"type":"array","items":{"anyOf":[{"type":"number"},{"type":"null"}]}}""", card["properties"]!!["xs"]!!.toJson())
        assertEquals("""{"anyOf":[{"type":"boolean"},{"type":"string","const":"percent"}]}""", card["properties"]!!["s"]!!.toJson())
        assertEquals("""{"type":"array","items":{"anyOf":[{"type":"string"},{"type":"null","const":null}]}}""", card["properties"]!!["c"]!!.toJson())
        assertEquals("""["v","xs"]""", card["required"]!!.toJson())
        // react-lang lists ActionExpression only when a prop takes an action.
        assertEquals(null, spec["schema"]!!["\$defs"]!!["ActionExpression"])
    }

    @Test
    fun namesAreOneNamespaceWithTheBuiltIns() {
        val count = OpenUIFunctionDefinition("Count", "", emptyList(), OpenUIPropType.Number, OpenUIFunctionImpl { OpenUIValue.of(1.0) })
        assertTrue("built-in" in assertFailsWith<OpenUILibraryException> { OpenUILibrary(components = listOf(card), functions = listOf(count)) }.message!!)
        val clash = OpenUIActionDefinition<Act>("ParityCard", "", emptyList()) { null }
        assertFailsWith<OpenUILibraryException> { OpenUILibrary(components = listOf(card), actions = listOf(clash)) }
        assertFailsWith<OpenUILibraryException> { OpenUILibrary(components = listOf(card), functions = listOf(fn, fn)) }
    }

    @Test
    fun extendAddsFunctionsKeepsTheRootAndThrowsOnAnExistingName() {
        val base = OpenUILibrary(components = listOf(card, field), functions = listOf(fn), actions = listOf(act))
        val fn2 = OpenUIFunctionDefinition("ParityFn2", "Added.", listOf(OpenUIProp.number("a", required = true)), OpenUIPropType.Number, OpenUIFunctionImpl { it["a"]!! })
        val extended = base.extend(functions = listOf(fn2))
        assertEquals("ParityCard", extended.root)
        val spec = OpenUIValue.fromJson(extended.specJson)
        assertEquals("ParityFn2(a: number) → number", spec["functions"]!!["ParityFn2"]!!["signature"]!!.stringOrNull())
        assertNotNull(spec["actions"]!!["ParityAct"])
        // react-lang `add`: a function or component of an existing name is a mistake.
        assertFailsWith<OpenUILibraryException> { base.extend(functions = listOf(fn)) }
        assertFailsWith<OpenUILibraryException> { base.extend(listOf(card)) }
    }

    @Test
    fun aLibraryFunctionRunsInExpressions() {
        val result = parity.built.lang.parse("root = ParityCard(@ParityFn(2, \"x\"), 1, null, \"calm\", [], {}, [], \"leaf\")")
        val errors = ArrayList<OpenUIError>()
        val tree = result.evaluateRoot(EvaluationContext(state = OpenUIObject.Empty, reportError = { errors += it }))
        assertEquals("2.0x", tree?.props?.get("title")?.stringOrNull(), errors.toString())
    }

    @Test
    fun aTypedHandlerTakesItsActionOnly() {
        val got = ArrayList<TestCopy>()
        val lib = OpenUILibrary(root = card, components = listOf(card), actions = listOf(TestCopyAction))
        val handlers = openUIActions { on(TestCopyAction) { got.add(it) } }
        assertTrue(handlers.handle(lib, OpenUIActionEvent.Custom("TestCopy", OpenUIObject.of("text" to OpenUIValue.of("hi")), null, null)))
        assertEquals(listOf(TestCopy("hi")), got)
        assertFalse(handlers.handle(lib, OpenUIActionEvent.Custom("TestCopy", OpenUIObject.Empty, null, null)), "params that do not decode are not consumed")
        assertFalse(handlers.handle(lib, OpenUIActionEvent.Custom("Other", OpenUIObject.Empty, null, null)), "an action the library does not define")
        assertFalse(openUIActions { }.handle(lib, OpenUIActionEvent.Custom("TestCopy", OpenUIObject.of("text" to OpenUIValue.of("hi")), null, null)))
        // A handler for another action of the same name (not the value the library lists) does not take it.
        val other = OpenUIActionDefinition("TestCopy", "", listOf(OpenUIProp.string("text", required = true))) { p -> p["text"]?.stringOrNull()?.let(::TestCopy) }
        assertFalse(openUIActions { on(other) { got.add(it) } }.handle(lib, OpenUIActionEvent.Custom("TestCopy", OpenUIObject.of("text" to OpenUIValue.of("x")), null, null)))
        assertEquals(listOf(TestCopy("hi")), got)
    }

    @Test
    fun previewValuesForRefsAndPlans() {
        var pressed = 0
        val plan = OpenUIActionPlan.preview { pressed++ }
        plan()
        assertEquals(1, pressed)
        assertFalse(plan == OpenUIActionPlan.preview { pressed++ }, "another preview is another plan")
        val content: @androidx.compose.runtime.Composable () -> Unit = {}
        val child = OpenUIChild.preview("Card", content)
        assertEquals("Card", child.typeName)
        assertEquals(child, OpenUIChild.preview("Card", content))
        assertFalse(child == OpenUIChild.preview("Card") {}, "another content is another child")
    }

    @Test
    fun anActionPlanRunsAndIgnoresASecondPressWhileItsMutationLoads() {
        val held = CompletableDeferred<Unit>()
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(basicLibrary(), OpenUIToolProvider { _, _ -> held.await(); OpenUIObject.Empty },
            coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update("root = Stack([save])\nm = Mutation(\"save\", {})\nsave = Button(\"Save\", Action([@Run(m), @ToAssistant(\"Saved\")]))", false)
        val button = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.node
        val plan = OpenUIComponentContext(button, button.content, s, ReadSet()).actionPlan("action")!!
        plan()
        plan()   // the mutation step still awaits its tool: this press does nothing (react-lang)
        held.complete(Unit)
        assertEquals("Saved", (events.single() as OpenUIActionEvent.ContinueConversation).message)
        assertEquals(plan, OpenUIComponentContext(button, button.content, s, ReadSet()).actionPlan("action"), "same prop, plan and label")
        assertNull(OpenUIComponentContext(button, button.content, s, ReadSet()).actionPlan("missing"))
    }

    @Test
    fun theStateHolderSavesAsJson() {
        val h = OpenUIState("""{"${'$'}n":2,"f":{"a":{"value":"x"}}}""")
        assertEquals("""{"${'$'}n":2,"f":{"a":{"value":"x"}}}""", h.toJson())
        val saved = with(OpenUIState.Saver) { androidx.compose.runtime.saveable.SaverScope { true }.save(h) }!!
        assertEquals(h.toJson(), OpenUIState.Saver.restore(saved)!!.toJson())
        assertEquals("{}", OpenUIState("not json").toJson(), "invalid JSON starts empty")
        assertEquals("{}", OpenUIState("[1]").toJson(), "a non-object starts empty")
        // OpenUIStateSnapshot.fromJson throws on both, as Swift's OpenUIStateSnapshot(json:).
        for (bad in listOf("not json", "[1]", "\"x\"", "null", "2")) {
            val e = assertFailsWith<OpenUIException>(bad) { OpenUIStateSnapshot.fromJson(bad) }
            assertEquals(OpenUIErrorCode.ParseFailed, e.error.code, bad)
        }
        assertEquals(emptyList(), OpenUIStateSnapshot.fromJson("{}").keys)
        val big = OpenUIState("""{"${'$'}t":"${"x".repeat(OpenUIState.MaxSavedChars)}"}""")
        assertNull(with(OpenUIState.Saver) { androidx.compose.runtime.saveable.SaverScope { true }.save(big) }, "a state over the cap is not put in the Bundle")
        // The session restores from it and keeps it current.
        val s = OpenUISession(basicLibrary(), initialState = h.snapshot, coroutineContext = Dispatchers.Unconfined)
        s.stateHolder = h
        s.update("\$n = 0\nroot = Stack([TextContent(\"n \" + \$n)])", false)
        s.writeState("\$n", OpenUIValue.of(3.0))
        assertEquals(3.0, (OpenUIValue.fromJson(h.toJson()) as OpenUIObject)["\$n"]?.numberOrNull())
        assertEquals(emptyList(), s.errors)
        // Past the Bundle cap the state is not dropped silently: the message reports it.
        s.writeState("\$n", OpenUIValue.of("x".repeat(OpenUIState.MaxSavedChars)))
        assertEquals(listOf("size-limit"), s.errors.map { it.code.wire })
        s.writeState("\$n", OpenUIValue.of(4.0))
        assertEquals(emptyList(), s.errors, "back under the cap")
    }
}
