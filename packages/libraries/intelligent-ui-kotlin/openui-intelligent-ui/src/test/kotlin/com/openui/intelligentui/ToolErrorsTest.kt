package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIErrorCode
import com.openui.lang.OpenUIErrorSource
import com.openui.lang.OpenUIObject
import com.openui.compose.OpenUIToolProvider
import com.openui.lang.OpenUIValue
import java.util.concurrent.atomic.AtomicReference
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * A tool that throws: the message stays drawn with the query's default, the failure is reported as a
 * tool error and nothing reaches the thread's uncaught handler. `TODO()` throws an Error, not an Exception.
 */
@RunWith(RobolectricTestRunner::class)
class ToolErrorsTest {
    private val program = """
        root = Col([Text("Plan: " + account.plan), Button("Save", Action([@Run(m), @ToAssistant("Saved")]))])
        account = Query("get_account", {}, {plan: "unknown"})
        m = Mutation("save", {})
    """.trimIndent() + "\n"

    private fun Screen.until(what: String, condition: () -> Boolean) {
        val end = System.currentTimeMillis() + 5_000
        while (!condition()) {
            if (System.currentTimeMillis() > end) throw AssertionError("timed out waiting for $what; errors=${errors.lastOrNull()}, texts=${texts()}")
            Thread.sleep(10)
            frames(1)
        }
    }

    private fun withTools(tools: OpenUIToolProvider, block: Screen.() -> Unit) {
        val uncaught = AtomicReference<Throwable?>(null)
        val old = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { _, e -> uncaught.set(e) }
        try {
            Screen(tools = tools).use { it.block() }
            assertEquals(null, uncaught.get())
        } finally { Thread.setDefaultUncaughtExceptionHandler(old) }
    }

    @Test
    fun aQueryWhoseToolThrowsAnErrorKeepsItsDefaultOnScreen() {
        for (step in listOf(0, 1, 40)) withTools(OpenUIToolProvider { _, _ -> TODO("not yet") }) {
            if (step == 0) show(program) else stream(program, step)
            until("a query error (step $step)") { lastErrors.any { it.source == OpenUIErrorSource.Query } }
            assertEquals(OpenUIErrorCode.ToolError, lastErrors.single { it.source == OpenUIErrorSource.Query }.code, "step $step")
            assertTrue(texts().contains("Plan: unknown"), "step $step: ${texts()}")
            assertTrue(texts().contains("Save"), "step $step: ${texts()}")
        }
    }

    @Test
    fun aMutationWhoseToolThrowsAnErrorReportsItAndStopsTheAction() = withTools(OpenUIToolProvider { name, _ ->
        if (name == "save") TODO("not yet")
        OpenUIObject.of("plan" to OpenUIValue.of("free"))
    }) {
        show(program)
        until("the query result") { texts().contains("Plan: free") }
        click("Save")
        until("a mutation error") { lastErrors.any { it.source == OpenUIErrorSource.Mutation } }
        assertEquals(OpenUIErrorCode.ToolError, lastErrors.single { it.source == OpenUIErrorSource.Mutation }.code)
        assertEquals(emptyList(), actions.toList())
        assertTrue(texts().contains("Plan: free"), texts().toString())
    }
}
