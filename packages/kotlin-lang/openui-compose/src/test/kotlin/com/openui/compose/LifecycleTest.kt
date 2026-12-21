package com.openui.compose

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIActionPlanValue

/** Ownership and the stable provider: repeated inputs cost nothing; a gone session runs nothing. */
class LifecycleTest {
    private val lib = basicLibrary()
    private val program = """
        root = Stack([TextContent("Plan: " + account.plan), save])
        account = Query("get_account", {}, {plan: "unknown"})
        m = Mutation("save", {})
        save = Button("Save", Action([@Run(m), @ToAssistant("Saved")]))
    """.trimIndent()

    @Test
    fun repeatedUpdatesAndProvidersCallNothing() {
        var calls = 0
        var errorsCalls = 0
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onError = { errorsCalls++ })
        repeat(1000) {
            s.setLatest(OpenUIToolProvider { _, _ -> calls++; OpenUIObject.of("plan" to OpenUIValue.of("free")) }, {}, { errorsCalls++ }, {})
            s.update(program, false)
        }
        assertEquals(1, calls)
        assertEquals(1, errorsCalls)
    }

    @Test
    fun nothingRunsAfterDeactivate() {
        val held = CompletableDeferred<Unit>()
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, OpenUIToolProvider { name, _ ->
            if (name == "save") held.await()
            OpenUIObject.of("plan" to OpenUIValue.of("free"))
        }, coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.update(program, false)
        val button = (s.rootInfo!!.slots[0].second[1] as OpenUISlotItem.Child).info
        s.actions.press(button.node, "Save", button.props.first { it.first == "action" }.second as OpenUIActionPlanValue, false, true)
        s.deactivate()
        held.complete(Unit)
        assertEquals(emptyList(), events)
    }

    @Test
    fun pressesRunWhileStreaming() {
        // react-lang triggerAction runs while a plain message streams; only a control's `enabled` stops a tap.
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        s.append("root = Stack([ListBlock([ListItem(\"Row\", null, null, \"Go\", @ToAssistant(\"hi\"))])])")
        val list = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
        val row = (list.slots[0].second[0] as OpenUISlotItem.Child).info
        val action = row.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.actions.press(row.node, "Row", action, false, false)
        assertEquals(1, events.size)
        s.finish()
        s.actions.press(row.node, "Row", action, false, false)
        assertEquals(2, events.size)
    }

    @Test
    fun activateRefetchesAfterDeactivate() {
        var calls = 0
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> calls++; kotlinx.coroutines.awaitCancellation() }, coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        assertEquals(1, calls)
        s.deactivate()
        s.activate()
        assertEquals(2, calls)
    }

    @Test
    fun replaceWithEmptyTextClearsTheMessage() {
        val errors = ArrayList<List<OpenUIError>>()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> OpenUIValue.NULL }, coroutineContext = Dispatchers.Unconfined, onError = { errors.add(it) })
        s.update(program, false)
        s.replace("")
        assertEquals(null, s.rootInfo)
        assertEquals(emptyList(), errors.last())
    }

    @Test
    fun aStreamedMessageIsPressableOnceItEnds() {
        val reply = """
            root = Stack([hi, form])
            hi = Button("Say hi", Action([@ToAssistant("Hi there")]), "secondary")
            form = Form("signup", btns, [nameField])
            nameField = FormControl("Name", Input("name", "Your name", "text", {required: true}))
            btns = Buttons([submit])
            submit = Button("Sign me up", Action([@ToAssistant("Sign me up")]), "primary")
        """.trimIndent()
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { events.add(it) })
        var text = ""
        s.update(text, true)
        for (chunk in reply.chunked(12)) {
            text += chunk
            s.update(text, true)
        }
        val button = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
        val action = button.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.update(text, false)
        s.actions.press(button.node, "Say hi", action, false, true)
        assertEquals(1, events.size)
        val e = events.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Hi there", e.message)
        assertEquals(null, e.formName)
    }
}
