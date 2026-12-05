package com.openui.compose

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * `OpenUIForm(name) { ... submit(label, action) }`, a form of your own (react-ui Form's FormNameContext
 * + useCreateFormValidation): the fields drawn inside keep their values under the form's name and
 * validate on submit; a form inside another is its own; the label or the action goes out with the
 * form's state; outside a message submit calls the preview handler.
 */
@OptIn(OpenUIInternalApi::class)
class OpenUIFormTest {
    private val fields = HashMap<String, OpenUIField<String?>>()
    private val scopes = HashMap<String, OpenUIFormScope>()

    /** What openui-ksp generates for `Line(name: String, value: OpenUIBinding<String?>, rules: OpenUIRules? = null)`. */
    private val line = testComponent("Line", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.string("value", bindable = true), OpenUIProp.of("rules", OpenUIRules.type),
    )) { ctx ->
        val name = ctx.string("name") ?: ""
        val value = ctx.binding<String?>("value", null, { v -> v.stringOrNull() }, { x -> if (x == null) OpenUIValue.NULL else OpenUIValue.of(x) })
        OpenUIComponentBody(ctx) { fields[name] = rememberOpenUIField(name, value, OpenUIRules.of(ctx.value("rules"))) }
    }

    /** `Booking(name: String, fields: OpenUIChildren, onSubmit: OpenUIActionPlan? = null)` whose body is `OpenUIForm(name) { fields(); ... }`. */
    private val booking = testComponent("Booking", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.children("fields", required = true), OpenUIProp.action("onSubmit"),
    )) { ctx ->
        val name = ctx.string("name") ?: ""
        val fieldsOf = ctx.anyChildren("fields")
        val onSubmit = ctx.actionPlan("onSubmit")
        OpenUIComponentBody(ctx) {
            OpenUIForm(name) {
                scopes[name] = this
                Column { fieldsOf() }
                // The trigger inside the form is the form's.
                triggers[name] = LocalOpenUITrigger.current
                plans[name] = onSubmit
            }
        }
    }
    private val triggers = HashMap<String, OpenUITrigger>()
    private val plans = HashMap<String, OpenUIActionPlan?>()

    /** A library Form (an `OpenUIForm`) that draws any children. */
    private val formKeys = HashMap<String, com.openui.compose.runtime.FormKey>()
    private val group = testComponent("Group", props = listOf(OpenUIProp.string("name", required = true), OpenUIProp.children("children", required = true))) { ctx ->
        OpenUIComponentBody(ctx) {
            val name = ctx.string("name") ?: ""
            OpenUIForm(name) {
                formKeys[name] = LocalOpenUIForm.current!!.key
                Column { ctx.Children("children") }
            }
        }
    }

    private val lib = OpenUILibrary(basicComponents + line + booking + group, "Stack")

    private fun shown(program: String, block: (s: OpenUISession, events: List<OpenUIActionEvent>, frame: () -> Unit) -> Unit) {
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, onAction = { events.add(it) }, coroutineContext = Dispatchers.Unconfined).also { it.update(program, false) }
        val scene = ImageComposeScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        val frame: () -> Unit = { t += 16_000_000; scene.render(t) }
        try { frame(); frame(); block(s, events, frame) } finally { scene.close() }
    }

    @Test
    fun submitValidatesTheFormThenSendsTheLabelWithItsState() {
        if (!skiaAvailable) return
        shown("root = Stack([Booking(\"trip\", [Line(\"seat\", null, {required: true}), Line(\"meal\")])])") { s, events, frame ->
            val form = scopes.getValue("trip")
            assertEquals("trip", form.name)
            form.submit("Book", null)
            frame()
            assertEquals("This field is required", fields.getValue("seat").error, "submit validated the form")
            assertTrue(events.isEmpty(), "a failing form sends nothing")
            fields.getValue("seat").value = "12A"
            fields.getValue("meal").value = "veg"
            frame()
            assertEquals("""{"trip":{"seat":{"value":"12A"},"meal":{"value":"veg"}}}""", s.state.toJson(), "the values live under the form's name")
            form.submit("Book", null)
            val e = events.single() as OpenUIActionEvent.ContinueConversation
            assertEquals("Book", e.message)
            assertEquals("trip", e.formName)
            assertEquals("""{"trip":{"seat":{"value":"12A"},"meal":{"value":"veg"}}}""", e.formState!!.toJson())
        }
    }

    @Test
    fun aFormOfBoundFieldsSendsThePageStateWithItsVariables() {
        if (!skiaAvailable) return
        // react-lang: the fields write their $variables, the form has no entry, so getFormPayload sends the
        // whole state; onStateUpdate reports the declared defaults with the edit.
        val events = ArrayList<OpenUIActionEvent>()
        val updates = ArrayList<String>()
        val s = OpenUISession(lib, onAction = { events.add(it) }, onStateUpdate = { updates.add(it.toJson()) },
            coroutineContext = Dispatchers.Unconfined)
        s.update("\$seat = \"\"\n\$trip = \"Round trip\"\nroot = Stack([Booking(\"trip\", [Line(\"seat\", \$seat)])])", false)
        val scene = ImageComposeScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        val frame: () -> Unit = { t += 16_000_000; scene.render(t) }
        try {
            frame(); frame()
            assertTrue(updates.isEmpty(), "declared defaults fire no onStateUpdate")
            fields.getValue("seat").value = "12A"
            frame()
            assertEquals("""{"${'$'}seat":"12A","${'$'}trip":"Round trip"}""", updates.last())
            scopes.getValue("trip").submit("Book", null)
            val e = events.single() as OpenUIActionEvent.ContinueConversation
            assertEquals("trip", e.formName)
            assertEquals("""{"${'$'}seat":"12A","${'$'}trip":"Round trip"}""", e.formState!!.toJson())
        } finally { scene.close() }
    }

    @Test
    fun submitRunsTheActionWithTheFormAndTheTriggerInsideIsTheForms() {
        if (!skiaAvailable) return
        shown("root = Stack([Booking(\"trip\", [Line(\"seat\", null, {required: true})], Action([@ToAssistant(\"Booked\")]))])") { _, events, frame ->
            val plan = plans.getValue("trip")
            // The trigger inside the form validates this form (LocalOpenUITrigger with validateForm = true).
            triggers.getValue("trip")("Book", plan, true)
            frame()
            assertEquals("This field is required", fields.getValue("seat").error)
            assertTrue(events.isEmpty())
            fields.getValue("seat").value = "1C"
            frame()
            scopes.getValue("trip").submit("Book", plan)
            val e = events.single() as OpenUIActionEvent.ContinueConversation
            assertEquals("Booked", e.message)
            assertEquals("trip", e.formName, "the action's steps carry the form")
        }
    }

    @Test
    fun aFormInsideALibraryFormIsItsOwnAndALibraryFormStillWorks() {
        if (!skiaAvailable) return
        shown("root = Group(\"outer\", [Line(\"a\", null, {required: true}), Booking(\"inner\", [Line(\"b\", null, {required: true})])])") { s, _, frame ->
            scopes.getValue("inner").submit("Go", null)
            frame()
            assertEquals("This field is required", fields.getValue("b").error, "the inner form validated its field")
            assertNull(fields.getValue("a").error, "not the outer form's")
            fields.getValue("a").value = "x"
            fields.getValue("b").value = "y"
            frame()
            assertEquals("""{"outer":{"a":{"value":"x"}},"inner":{"b":{"value":"y"}}}""", s.state.toJson())
            // The library form validates its own field only.
            fields.getValue("a").value = null
            frame()
            assertEquals(false, s.forms.validate(formKeys.getValue("outer")))
            frame()
            assertEquals("This field is required", fields.getValue("a").error)
        }
    }

    @Test
    fun outsideAMessageSubmitCallsThePreviewHandler() {
        if (!skiaAvailable) return
        var pressed = 0
        var scope: OpenUIFormScope? = null
        val scene = ImageComposeScene(100, 100, Density(1f)) { OpenUIForm("f") { scope = this } }
        try {
            scene.render(0)
            scope!!.submit("Go", OpenUIActionPlan.preview { pressed++ })
            assertEquals(1, pressed)
            assertEquals("f", scope!!.name)
        } finally { scene.close() }
    }
}
