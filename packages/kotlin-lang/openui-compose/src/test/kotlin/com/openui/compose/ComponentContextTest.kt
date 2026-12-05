package com.openui.compose

import com.openui.compose.runtime.ReadSet
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray
import com.openui.lang.get

/**
 * The component context generated readers use, without a UI: `has`, components inside plain
 * objects, item context, raw-value validation.
 */
class ComponentContextTest {
    private val probe = testComponent(
        "Probe",
        props = listOf(OpenUIProp.string("id"), OpenUIProp.string("title"), OpenUIProp.any("footer"), OpenUIProp.action("action")),
    ) {}
    private val lib = OpenUILibrary(basicComponents + probe, "Stack")

    private class Run(lib: OpenUILibrary, program: String, streaming: Boolean = false) {
        val actions = ArrayList<OpenUIActionEvent>()
        var updates = 0
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { actions.add(it) }, onStateUpdate = { updates++ })
        init {
            s.append(program)
            if (!streaming) s.finish()
        }

        fun info(vararg path: Int): OpenUINodeInfo {
            var info = s.rootInfo!!
            for (i in path) info = (info.slots.first().second[i] as OpenUISlotItem.Child).info
            return info
        }

        fun ctx(vararg path: Int): OpenUIComponentContext = info(*path).node.let { OpenUIComponentContext(it, it.content, s, ReadSet()) }
    }

    @Test
    fun hasTellsAnExplicitNullFromAnAbsentProp() {
        val r = Run(lib, "root = Stack([Probe(null, \"t\"), Probe(), Probe(\"x\")])")
        assertTrue(r.ctx(0).has("id"), "explicit null")
        assertTrue(r.ctx(0).value("id").isNull)
        assertTrue(r.ctx(0).has("title"))
        assertFalse(r.ctx(1).has("id"), "absent")
        assertFalse(r.ctx(0).has("footer"), "absent trailing prop")
        assertTrue(r.ctx(2).has("id"))
    }

    @Test
    fun componentsInsidePlainObjectsAreChildrenButNotTreeSlots() {
        val r = Run(lib, "root = Stack([Probe(\"a\", \"t\", {price: TextContent(\"9\"), more: {button: Button(\"Buy\")}, list: [TextContent(\"x\"), \"y\"], note: \"plain\"})])")
        val ctx = r.ctx(0)
        assertEquals("TextContent", ctx.childOf("footer.price")?.typeName)
        assertEquals("Button", ctx.childOf("footer.more.button")?.typeName)
        assertEquals(listOf("TextContent", "y"), ctx.childrenOf("footer.list").map { it.typeName ?: it.toString().removePrefix("OpenUIChild(").removeSuffix(")") })
        assertTrue(ctx.childrenOf("footer.note").isEmpty())
        assertNull(ctx.childOf("footer.missing"))
        // Plain objects are data in the render tree (CONTRACT section 3 rule 4).
        assertTrue(r.info(0).slots.none { it.first.startsWith("footer") })
        // The value itself is unchanged.
        assertEquals("plain", ctx.value("footer")["note"]?.stringOrNull())
    }

    @Test
    fun objectChildrenKeepTheirNodeWhileStreaming() {
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined)
        s.append("root = Stack([Probe(\"a\", \"t\", {button: Button(\"Bu")
        val first = OpenUIComponentContext((s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.node, (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.node.content, s, ReadSet()).childOf("footer.button")
        s.append("y now\")})])")
        s.finish()
        val node = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.node
        val second = OpenUIComponentContext(node, node.content, s, ReadSet()).childOf("footer.button")
        assertEquals(first?.key, second?.key, "positional identity, no remount")
        val info = (second!!.entry as OpenUISlotItem.Child).info
        assertEquals("\"Buy now\"", info.props.first { it.first == "label" }.second.toJson())
    }

    @Test
    fun itemContextIsAppendedToToAssistantStepsAsReactUiDoes() {
        val r = Run(lib, """
            root = Stack([Probe("a", "t", null, Action([@ToAssistant("Open"), @ToAssistant("Ctx", "existing"), @OpenUrl("https://x.test")]))])
        """.trimIndent())
        val ctx = r.ctx(0)
        val item = OpenUIObject.of("itemIndex" to OpenUIValue.of(0), "itemId" to OpenUIValue.NULL, "itemTitle" to OpenUIValue.of("Lobby"))
        ctx.trigger("Lobby", ctx.actionPlan("action"), false, item)
        assertEquals(3, r.actions.size)
        val a = r.actions[0] as OpenUIActionEvent.ContinueConversation
        assertEquals("""Selected item: {"itemIndex":0,"itemId":null,"itemTitle":"Lobby"}""", a.context?.stringOrNull())
        assertEquals("""{"context":"Selected item: {\"itemIndex\":0,\"itemId\":null,\"itemTitle\":\"Lobby\"}"}""", a.params.toJson())
        val b = r.actions[1] as OpenUIActionEvent.ContinueConversation
        assertEquals("existing\nSelected item: {\"itemIndex\":0,\"itemId\":null,\"itemTitle\":\"Lobby\"}", b.context?.stringOrNull())
        assertTrue(r.actions[2] is OpenUIActionEvent.OpenUrl)
        // An empty context changes nothing.
        r.actions.clear()
        ctx.trigger("Lobby", ctx.actionPlan("action"), false, OpenUIObject.Empty)
        assertNull((r.actions[0] as OpenUIActionEvent.ContinueConversation).context)
        assertEquals("existing", (r.actions[1] as OpenUIActionEvent.ContinueConversation).context?.stringOrNull())
    }

    @Test
    fun validationRunsTheRulesOnTheRawValue() {
        val required = OpenUIObject.of("required" to OpenUIValue.of(true))
        // A record with no true: text "[object Object]" would pass; the raw value does not.
        assertEquals("At least one option is required", validateFieldRules(OpenUIObject.of("a" to OpenUIValue.of(false)), required))
        assertNull(validateFieldRules(OpenUIObject.of("a" to OpenUIValue.of(true)), required))
        assertEquals("This field is required", validateFieldRules(OpenUIArray(emptyList()), required))
        assertNull(validateFieldRules(OpenUIArray(listOf(OpenUIValue.of("x"))), required))
        val min = OpenUIObject.of("min" to OpenUIValue.of(5))
        assertEquals("Must be at least 5", validateFieldRules(OpenUIValue.of(3), min), "a range's first value")
        assertNull(validateFieldRules(OpenUIValue.of(7), min))
    }
}
