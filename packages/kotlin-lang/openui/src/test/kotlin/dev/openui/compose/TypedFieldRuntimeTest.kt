package dev.openui.compose

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import dev.openui.compose.runtime.ReadSet
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Typed form fields (`rememberOpenUIField`) and literal bindings, as generated code uses them:
 * focus and blur, an edit clearing the error, validation of the raw value, literal bindings kept in
 * the message's state under the prop name, equal bindings / plans / triggers, and missing tool
 * handlers going through the error flow.
 */
@OptIn(OpenUIInternalApi::class)
class TypedFieldRuntimeTest {
    private val fields = HashMap<String, OpenUIFieldValue<*>>()
    private val intFields = HashMap<String, OpenUIFieldValue<Int>>()

    /** Like what openui-ksp generates for `Seats(name: String, value: OpenUIBinding<Int>, rules: OpenUIRules? = null)`, the value prop left optional so a field without one is tested. */
    private val seats = testComponent("Seats", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.number("value", bindable = true), OpenUIProp.of("rules", OpenUIRules.type),
    )) { ctx ->
        val name = ctx.string("name") ?: ""
        val value = ctx.binding("value", 0, { v -> v.numberOrNull()?.toInt() }, { x -> OpenUIValue.of(x.toDouble()) })
        val field = rememberOpenUIField(name, value, OpenUIRules.of(ctx.value("rules")))
        fields[name] = field
        intFields[name] = field
    }

    /** The same for `Agree(name: String, value: OpenUIBinding<Boolean>, rules: OpenUIRules? = null)`. */
    private val agree = testComponent("Agree", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.bool("value", bindable = true), OpenUIProp.of("rules", OpenUIRules.type),
    )) { ctx ->
        val name = ctx.string("name") ?: ""
        val value = ctx.binding("value", false, { v -> v.boolOrNull() }, { x -> OpenUIValue.of(x) })
        fields[name] = rememberOpenUIField(name, value, OpenUIRules.of(ctx.value("rules")))
    }

    /** `Counter(count: OpenUIBinding<Int>)`, a binding that is not a form field. */
    private val counter = testComponent("Counter", props = listOf(OpenUIProp.number("count", bindable = true))) {}

    /** A form scope that takes any children. */
    private val formKeys = HashMap<String, dev.openui.compose.runtime.FormKey>()
    private val group = testComponent("Group", props = listOf(OpenUIProp.string("name", required = true), OpenUIProp.children("children", required = true))) { ctx ->
        OpenUIComponentBody(ctx) {
            val name = ctx.string("name") ?: ""
            OpenUIForm(name) {
                formKeys[name] = LocalOpenUIForm.current!!.key
                Column { ctx.Children("children") }
            }
        }
    }

    private val lib = OpenUILibrary(basicComponents + seats + agree + counter + group, "Stack")

    private fun session(program: String, initial: OpenUIState? = null): OpenUISession =
        OpenUISession(lib, initialState = initial, coroutineContext = Dispatchers.Unconfined).also { it.update(program, false) }

    private fun child(info: OpenUINodeInfo, index: Int = 0) = (info.slots[0].second[index] as OpenUIEntry.Child).info

    private fun ctx(s: OpenUISession, info: OpenUINodeInfo) = OpenUIComponentContext(info.node, info.node.content, s, ReadSet())

    private fun count(s: OpenUISession, info: OpenUINodeInfo): OpenUIBinding<Int> =
        ctx(s, info).binding("count", 0, { v -> v.numberOrNull()?.toInt() }, { x -> OpenUIValue.of(x.toDouble()) })

    /** Shows [s] and runs [block] with a frame function; the fields register while shown. */
    private fun shown(s: OpenUISession, block: (frame: () -> Unit) -> Unit) {
        val scene = ImageComposeScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        val frame: () -> Unit = { t += 16_000_000; scene.render(t) }
        try { frame(); block(frame) } finally { scene.close() }
    }

    private fun intField(name: String) = intFields.getValue(name)

    private fun form(s: OpenUISession) = child(s.rootInfo!!).node

    @Test
    fun theFirstNotFocusedCallbackIsNoBlur() {
        if (!skiaAvailable) return
        val s = session("root = Stack([Group(\"f\", [Seats(\"seats\", null, {required: true})])])")
        shown(s) { frame ->
            val f = fields.getValue("seats")
            // Compose reports "not focused" when the control appears: no validation.
            f.focusChanged(false)
            frame()
            assertNull(f.error)
            f.focusChanged(true)
            f.focusChanged(false)
            frame()
            assertEquals("This field is required", f.error, "a blur after a focus validates")
            f.focusChanged(true)
            frame()
            assertNull(f.error, "focus clears the error")
        }
    }

    @Test
    fun anEditClearsTheErrorAndDoesNotValidate() {
        if (!skiaAvailable) return
        val s = session("root = Stack([Group(\"f\", [Seats(\"seats\", 1, {min: 5})])])")
        shown(s) { frame ->
            val f = intField("seats")
            f.focusChanged(true)
            f.focusChanged(false)
            frame()
            assertTrue(f.error != null, "1 is below the minimum")
            f.value = 2
            frame()
            assertNull(f.error, "the edit cleared it (react-ui Input: clearFieldError on change), though 2 still fails")
            assertEquals(2, f.value)
        }
    }

    @Test
    fun submitValidatesTheRawValueOfAnUntouchedField() {
        if (!skiaAvailable) return
        // react validates undefined for an untouched field: required fails whatever the type's empty value is.
        val s = session("root = Stack([Group(\"f\", [Seats(\"n\", null, {required: true}), Agree(\"ok\", null, {required: true}), Seats(\"m\", null, {min: 1})])])")
        shown(s) { frame ->
            assertFalse(s.forms.validate(formKeys.getValue("f")))
            frame()
            assertEquals("This field is required", fields.getValue("n").error, "an untouched Int")
            assertEquals("This field is required", fields.getValue("ok").error, "an untouched Boolean")
            assertNull(fields.getValue("m").error, "min on an untouched field is skipped, as in react")
            assertEquals(0, intField("n").value, "the field still reads the type's empty value")
        }
    }

    @Test
    fun aLiteralBindingLivesInTheStateUnderThePropName() {
        val s = session("root = Stack([Counter(7), Counter()])")
        val root = s.rootInfo!!
        val first = count(s, child(root, 0))
        assertEquals(7, first.value)
        assertEquals(0, count(s, child(root, 1)).value, "left out: the empty value")
        first.value = 8
        assertEquals("""{"count":{"value":8}}""", s.state.toJson(), "saved with the state (react-lang useStateField(\"count\", 7))")
        assertEquals(8, count(s, child(root, 0)).value)
        assertEquals(8, count(s, child(root, 1)).value, "like react, components with a prop of the same name share it")
        // Restored from the saved state.
        val restored = session("root = Stack([Counter(7), Counter()])", initial = s.state)
        assertEquals(8, count(restored, child(restored.rootInfo!!, 0)).value)
    }

    /**
     * react (useStateField's setter with null, captured in jsdom): `$count = 2` cleared stores undefined, so the
     * onStateUpdate state has no `$count` (`{"$count": undefined}`) and the default does not come back; a literal
     * `Stepper(3)` set to 4 then cleared stores `{"count":{"value":null}}` and shows its literal 3 again.
     */
    @Test
    fun clearSetsTheValueToNullAsReactsSetter() {
        val program = "\$count = 2\nroot = Stack([Counter(\$count), Counter(3)])"
        val s = session(program)
        val root = s.rootInfo!!
        val v = count(s, child(root, 0))
        v.clear()
        assertEquals("{}", s.state.toJson())
        assertEquals(0, v.value, "the type's empty value")
        s.update(program, false)
        assertEquals(0, count(s, child(s.rootInfo!!, 0)).value, "the default is not applied again")
        val lit = count(s, child(s.rootInfo!!, 1))
        lit.value = 4
        lit.clear()
        assertEquals("""{"count":{"value":null}}""", s.state.toJson())
        assertEquals(3, lit.value, "the literal again")
        val preview = OpenUIBinding.preview(5)
        preview.value = 6
        preview.clear()
        assertEquals(5, preview.value, "a preview goes back to its initial value")
    }

    /** `Note(name: String, value: OpenUIBinding<String?>, rules: OpenUIRules? = null)`: an optional text field. */
    private val note = testComponent("Note", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.string("value", bindable = true), OpenUIProp.of("rules", OpenUIRules.type),
    )) { ctx ->
        val name = ctx.string("name") ?: ""
        val value = ctx.binding<String?>("value", null, { v -> v.stringOrNull() }, { x -> if (x == null) OpenUIValue.NULL else OpenUIValue.of(x) })
        fields[name] = rememberOpenUIField(name, value, OpenUIRules.of(ctx.value("rules")))
    }

    /** react: a required form field typed "x" then set to null stores `{"contact":{"name":{"value":null}}}`; submit fails with "This field is required". */
    @Test
    fun aFormFieldSetToNullFailsRequired() {
        if (!skiaAvailable) return
        val s = OpenUISession(OpenUILibrary(basicComponents + note + group, "Stack"), coroutineContext = Dispatchers.Unconfined)
            .also { it.update("root = Stack([Group(\"contact\", [Note(\"name\", null, {required: true})])])", false) }
        shown(s) { frame ->
            @Suppress("UNCHECKED_CAST")
            val f = fields.getValue("name") as OpenUIFieldValue<String?>
            f.value = "x"
            frame()
            f.value = null
            frame()
            assertEquals("""{"contact":{"name":{"value":null}}}""", s.state.toJson())
            assertFalse(s.forms.validate(formKeys.getValue("contact")))
            frame()
            assertEquals("This field is required", f.error)
        }
    }

    @Test
    fun insideAFormALiteralBindingLivesInTheFormsEntry() {
        if (!skiaAvailable) return
        // The form is where the view is drawn (react-lang FormNameContext), so the binding is read while shown.
        val s = session("root = Stack([Group(\"f\", [Counter(1)])])")
        shown(s) { frame ->
            val c = child(child(s.rootInfo!!))
            count(s, c).value = 4
            frame()
            assertEquals("""{"f":{"count":{"value":4}}}""", s.state.toJson())
            assertEquals(4, count(s, c).value)
        }
    }

    /**
     * A node's form is where its view is drawn (react-lang FormNameContext), and only while it is: once
     * the view leaves, the node's form is the tree's again (none here), never the last one it was drawn in.
     */
    @Test
    fun aNodesFormFollowsItsViewAndResetsWhenTheViewLeaves() {
        if (!skiaAvailable) return
        val s = session("root = Stack([Counter(1)])")
        val visible = androidx.compose.runtime.mutableStateOf(true)
        val scene = ImageComposeScene(400, 400, Density(1f)) { if (visible.value) OpenUIForm("outer") { OpenUIView(s) } }
        try {
            scene.render(0)
            val c = child(s.rootInfo!!)
            assertEquals("outer", c.node.formName, "drawn inside the form")
            count(s, c).value = 4
            assertEquals("""{"outer":{"count":{"value":4}}}""", s.state.toJson())
            visible.value = false
            scene.render(16_000_000)
            assertEquals(null, c.node.formName, "the view left: no form any more")
            assertEquals(null, c.node.formScope)
        } finally { scene.close() }
    }

    @Test
    fun bindingsPlansAndTriggersAreEqualAcrossRuns() {
        val s = session("\$n = 1\nroot = Stack([Counter(\$n), Counter(2), b])\nb = Button(\"Go\", Action([@ToAssistant(\"go\")]))")
        val root = s.rootInfo!!
        assertEquals(count(s, child(root, 0)), count(s, child(root, 0)), "a variable")
        assertEquals(count(s, child(root, 1)), count(s, child(root, 1)), "a literal")
        assertNotEquals(count(s, child(root, 0)), count(s, child(root, 1)))
        val button = child(root, 2)
        assertEquals(ctx(s, button).actionPlan("action"), ctx(s, button).actionPlan("action"))
        assertEquals(ctx(s, button).trigger, ctx(s, button).trigger)
        assertNotEquals(ctx(s, button).trigger, ctx(s, child(root, 0)).trigger)
        assertNotEquals(OpenUIActionPlan.preview(), OpenUIActionPlan.preview())
    }

    @Test
    fun aMissingToolHandlerIsReportedOnlyWhenTheToolIsCalled() {
        val withTools = OpenUILibrary(root = basicComponents.first(), components = basicComponents, tools = listOf(TestSearchTool, TestPingTool))
        val s = OpenUISession(withTools, openUITools { tool("search_flights") { emptyList<Any>() } }, coroutineContext = Dispatchers.Unconfined)
        s.update("root = Stack([])", false)
        assertEquals(emptyList(), s.errors, "react-lang reports ToolNotFoundError only when the tool is called")
        s.update("root = Stack([TextContent(\"x\" + q)])\nq = Query(\"ping\", {}, null)", false)
        assertEquals(listOf("tool-not-found" to "ping"), s.errors.map { it.code.wire to it.toolName })
    }

    @Test
    fun aViewOfASessionReportsOnceAcrossLeavingAndReentering() {
        if (!skiaAvailable) return
        val reports = ArrayList<List<OpenUIError>>()
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined, onError = { reports.add(it) })
        s.update("root = Stack([Nope()])", false)
        val show = mutableStateOf(true)
        // A LazyColumn row going off screen and back: OpenUIView(session) leaves and re-enters the composition.
        val scene = ImageComposeScene(300, 300, Density(1f)) { if (show.value) OpenUIView(s) }
        try {
            scene.render(16_000_000)
            show.value = false
            scene.render(32_000_000)
            show.value = true
            scene.render(48_000_000)
        } finally { scene.close() }
        assertEquals(1, reports.size, reports.toString())
        assertTrue(reports.single().isNotEmpty())
    }
}
