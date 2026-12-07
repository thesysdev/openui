package com.openui.compose

import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.withTimeout
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIActionPlanValue

/**
 * A tool handler's own CancellationException (a `withTimeout` inside it) is a tool failure, as a rejected
 * promise is in react-lang (`tool-error`); only the cancellation of the session's own scope is deactivation.
 */
class ToolCancellationTest {
    private val lib = basicLibrary()
    private val program = """
        root = Stack([TextContent("Plan: " + account.plan), save])
        account = Query("get_account", {}, {plan: "unknown"})
        m = Mutation("save", {})
        save = Button("Save", Action([@Run(m), @ToAssistant("Saved")]))
    """.trimIndent()

    private fun waitFor(what: String, condition: () -> Boolean) {
        val end = System.currentTimeMillis() + 5_000
        while (!condition()) {
            if (System.currentTimeMillis() > end) throw AssertionError("timed out waiting for $what")
            Thread.sleep(10)
        }
    }

    @Test
    fun aQueryWhoseHandlerTimesOutSettlesWithAToolError() {
        val reported = AtomicReference<List<OpenUIError>>(emptyList())
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> withTimeout(20) { awaitCancellation() } },
            coroutineContext = Dispatchers.Unconfined, onError = { reported.set(it) })
        s.update(program, false)
        waitFor("a query error") { reported.get().any { it.source == ErrorSource.Query } }
        val e = reported.get().single { it.source == ErrorSource.Query }
        assertEquals(ErrorCode.ToolError, e.code)
        assertFalse(s.queries.isLoading())
    }

    @Test
    fun aMutationWhoseHandlerTimesOutFailsAndCanRunAgain() {
        val reported = AtomicReference<List<OpenUIError>>(emptyList())
        val saves = AtomicInteger()
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, OpenUIToolProvider { name, _ ->
            if (name == "save") { saves.incrementAndGet(); withTimeout(20) { awaitCancellation() } }
            OpenUIObject.of("plan" to OpenUIValue.of("free"))
        }, coroutineContext = Dispatchers.Unconfined, onError = { reported.set(it) }, onAction = { synchronized(events) { events.add(it) } })
        s.update(program, false)
        val button = (s.rootInfo!!.slots[0].second[1] as OpenUISlotItem.Child).info
        val plan = button.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.actions.press(button.node, "Save", plan, false, true)
        waitFor("the mutation to fail") { s.queries.mutationResults()["m"]?.status == LangMutationStatus.Error }
        waitFor("a mutation error") { reported.get().any { it.source == ErrorSource.Mutation } }
        assertEquals(ErrorCode.ToolError, reported.get().single { it.source == ErrorSource.Mutation }.code)
        // The failure halts the plan: no @ToAssistant.
        assertEquals(emptyList(), synchronized(events) { events.toList() })
        s.actions.press(button.node, "Save", plan, false, true)
        waitFor("a second call") { saves.get() == 2 }
    }

    @Test
    fun aQueryWhoseHandlerThrowsAnErrorSettlesWithAToolError() {
        val reported = AtomicReference<List<OpenUIError>>(emptyList())
        val uncaught = AtomicReference<Throwable?>(null)
        val old = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { _, e -> uncaught.set(e) }
        try {
            // `TODO()` throws NotImplementedError, an Error rather than an Exception.
            val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> TODO("not yet") },
                coroutineContext = Dispatchers.Unconfined, onError = { reported.set(it) })
            s.update(program, false)
            waitFor("a query error") { reported.get().any { it.source == ErrorSource.Query } }
            val e = reported.get().single { it.source == ErrorSource.Query }
            assertEquals(ErrorCode.ToolError, e.code)
            assertTrue(e.message.contains("not yet"), e.message)
            assertFalse(s.queries.isLoading())
            assertEquals(null, uncaught.get())
        } finally { Thread.setDefaultUncaughtExceptionHandler(old) }
    }

    @Test
    fun aMutationWhoseHandlerThrowsAnErrorFails() {
        val reported = AtomicReference<List<OpenUIError>>(emptyList())
        val events = ArrayList<OpenUIActionEvent>()
        val s = OpenUISession(lib, OpenUIToolProvider { name, _ ->
            if (name == "save") TODO("not yet")
            OpenUIObject.of("plan" to OpenUIValue.of("free"))
        }, coroutineContext = Dispatchers.Unconfined, onError = { reported.set(it) }, onAction = { synchronized(events) { events.add(it) } })
        s.update(program, false)
        val button = (s.rootInfo!!.slots[0].second[1] as OpenUISlotItem.Child).info
        val plan = button.props.first { it.first == "action" }.second as OpenUIActionPlanValue
        s.actions.press(button.node, "Save", plan, false, true)
        waitFor("the mutation to fail") { s.queries.mutationResults()["m"]?.status == LangMutationStatus.Error }
        waitFor("a mutation error") { reported.get().any { it.source == ErrorSource.Mutation } }
        assertEquals(ErrorCode.ToolError, reported.get().single { it.source == ErrorSource.Mutation }.code)
        assertEquals(emptyList(), synchronized(events) { events.toList() })
    }

    @Test
    fun deactivatingWhileAQueryRunsIsNotAnError() {
        val reported = AtomicReference<List<OpenUIError>>(emptyList())
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> awaitCancellation() },
            coroutineContext = Dispatchers.Unconfined, onError = { reported.set(it) })
        s.update(program, false)
        assertTrue(s.queries.isLoading())
        s.deactivate()
        Thread.sleep(50)
        assertEquals(emptyList(), reported.get().filter { it.source == ErrorSource.Query })
    }
}
