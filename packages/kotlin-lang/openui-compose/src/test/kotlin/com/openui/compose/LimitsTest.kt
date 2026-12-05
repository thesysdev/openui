package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIActionPlanValue

/** Each documented limit (OpenUILimits) and the hostile inputs the adversarial suite feeds. */
class LimitsTest {
    private companion object {
        /**
         * The time bound of the work-budget tests, after a warm-up run: one budget is a few ms here, so work
         * past it (a nested @Each evaluated in full, 200 mutations each with its own budget) takes seconds.
         */
        const val BOUND_MS = 1000
    }

    private val lib = basicLibrary()

    private fun run(program: String, limits: OpenUILimits = OpenUILimits.Default): Pair<OpenUISession, List<OpenUIError>> {
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, null, null, limits, {}, { errors = it }, {}, Dispatchers.Unconfined)
        s.append(program)
        s.finish()
        return s to errors
    }

    @Test
    fun nodeBudgetHolds() {
        val items = (1..200).joinToString(",") { "\"t$it\"" }
        // Scalars drawn as children count (a Stack's `any[]`); a typed list a component reads itself does not.
        val (s, errors) = run("root = Stack([$items])", OpenUILimits(nodes = 50))
        assertTrue(errors.any { it.code.wire == "size-limit" }, errors.toString())
        assertEquals(50, s.rootInfo!!.slots[0].second.size)
        val (_, dataErrors) = run("root = Stack([TagBlock([$items])])", OpenUILimits(nodes = 50))
        assertTrue(dataErrors.none { it.code.wire == "size-limit" }, dataErrors.toString())
    }

    @Test
    fun messageBytesAreCut() {
        val (_, errors) = run("root = Stack([TextContent(\"" + "x".repeat(2000) + "\")])", OpenUILimits(messageBytes = 1000))
        assertTrue(errors.any { it.code.wire == "size-limit" }, errors.toString())
    }

    @Test
    fun deepNestingDoesNotCrash() {
        val depth = 10_000
        val program = "root = " + "Stack([".repeat(depth) + "TextContent(\"x\")" + "])".repeat(depth)
        val t = Thread(null, { run(program) }, "small-stack", 512L * 1024)
        var failure: Throwable? = null
        t.setUncaughtExceptionHandler { _, e -> failure = e }
        t.start()
        t.join()
        assertEquals(null, failure)
    }

    private fun dag(levels: Int, leaf: String) =
        "a0 = [$leaf, $leaf]\n" + (1..levels).joinToString("") { "a$it = [a${it - 1}, a${it - 1}]\n" }

    @Test
    fun sharedArrayDagStaysWithinTheBudget() {
        val t0 = System.nanoTime()
        val (s, errors) = run(dag(40, "1") + "root = Stack([Table([Col(\"c\", a40)]), Stack(a40)])")
        val ms = (System.nanoTime() - t0) / 1e6
        assertTrue(ms < 2000, "DAG took $ms ms")
        assertTrue(errors.any { it.code.wire == "size-limit" }, errors.toString())
        // The text of a DAG array is bounded too, and never throws.
        val table = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info
        val col = (table.slots[0].second[0] as OpenUISlotItem.Child).info
        val data = col.node.element!!.props["data"]!!
        val t1 = System.nanoTime()
        val shown = data.toJsString(OpenUILimits.Default.textCharacters)
        assertTrue(shown.length <= OpenUILimits.Default.textCharacters && (System.nanoTime() - t1) / 1e6 < 500)
    }

    @Test
    fun nullAndObjectDagsStayWithinTheBudget() {
        for (leaf in listOf("null", "{}")) {
            val t0 = System.nanoTime()
            run(dag(40, leaf) + "root = Stack(a40)")
            assertTrue((System.nanoTime() - t0) / 1e6 < 2000, leaf)
        }
    }

    @Test
    fun longTextIsCutOnACodePoint() {
        val emoji = "\uD83D\uDE00"
        val (s, errors) = run("root = Stack([Label(\"" + "a" + emoji.repeat(40) + "\")])", OpenUILimits(textCharacters = 10))
        assertTrue(errors.any { it.code.wire == "size-limit" && it.path == "text" }, errors.toString())
        val label = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.props.first { it.first == "text" }.second.stringOrNull()!!
        assertEquals(9, label.length)
        assertTrue(!Character.isHighSurrogate(label.last()))
    }

    @Test
    fun refreshIntervalHasAFloor() {
        var calls = 0
        val dispatcher = kotlinx.coroutines.test.StandardTestDispatcher()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> calls++; OpenUIValue.of(1) }, coroutineContext = dispatcher)
        s.replace("root = Stack([TextContent(\"x\" + q)])\nq = Query(\"t\", {}, 0, 0.001)")
        dispatcher.scheduler.advanceTimeBy(3_500)
        dispatcher.scheduler.runCurrent()
        assertTrue(calls in 2..5, "calls $calls")
        s.deactivate()
    }

    @Test
    fun evaluationWorkIsBounded() {
        // Nested @Each is 10^6 evaluations before the node cap applies (security review #3): it stops at the
        // work budget with one size-limit error, on every reopen.
        val each = (1..6).fold("TextContent(\"x\")") { inner, i -> "@Each(l, \"v$i\", $inner)" }
        val program = "root = Stack([Stack($each)])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]"
        run(program) // warm-up: the bound below is about work, not the JIT of a cold CI runner
        repeat(2) {
            val t0 = System.nanoTime()
            val (s, errors) = run(program)
            val ms = (System.nanoTime() - t0) / 1e6
            assertTrue(ms < BOUND_MS, "took $ms ms")
            assertEquals(1, errors.count { it.code.wire == "size-limit" }, errors.toString())
            assertTrue(s.rootInfo != null)
        }
    }

    @Test
    fun statementsShareOnePassBudget() {
        // Every mutation (and query) is evaluated on each pass: 200 that read one heavy statement cost one
        // budget, not 200.
        val each = (1..6).fold("1") { inner, i -> "@Each(l, \"v$i\", $inner)" }
        val mutations = (1..200).joinToString("\n") { "m$it = Mutation(\"save\", {a: heavy})" }
        val program = "root = Stack([TextContent(\"x\")])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nheavy = $each\n$mutations"
        run(program) // warm-up, as above
        val t0 = System.nanoTime()
        val (s, _) = run(program)
        val ms = (System.nanoTime() - t0) / 1e6
        assertTrue(ms < BOUND_MS, "took $ms ms")
        assertTrue(s.rootInfo != null)
    }

    @Test
    fun pollingQueriesAreCapped() {
        var calls = 0
        var errors: List<OpenUIError> = emptyList()
        val dispatcher = kotlinx.coroutines.test.StandardTestDispatcher()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> calls++; OpenUIValue.of(1) }, onError = { errors = it }, coroutineContext = dispatcher)
        val queries = (1..30).joinToString("\n") { "q$it = Query(\"t\", {n: $it}, 0, 1)" }
        s.replace("root = Stack([TextContent(\"x\" + q1)])\n$queries")
        dispatcher.scheduler.runCurrent()
        assertEquals(30, calls)
        calls = 0
        dispatcher.scheduler.advanceTimeBy(1_500)
        dispatcher.scheduler.runCurrent()
        assertEquals(20, calls)
        val limit = errors.single { it.code.wire == "size-limit" }
        assertEquals("q21", limit.statementId)
        s.deactivate()
    }

    @Test
    fun toolErrorsAppendTheHandlersOwnText() {
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> throw IllegalStateException("connection refused") },
            onError = { errors = it }, coroutineContext = Dispatchers.Unconfined)
        s.update("root = Stack([TextContent(\"err=\" + m.error), save])\nq = Query(\"load\", {token: \"abc\"}, 0)\n" +
            "m = Mutation(\"save\", {token: \"abc\"})\nsave = Button(\"Save\", Action([@Run(m)]))", false)
        val button = (s.rootInfo!!.slots[0].second[1] as OpenUISlotItem.Child).info
        s.actions.press(button.node, "Save", button.props.first { it.first == "action" }.second as OpenUIActionPlanValue, false, true)
        // lang-core's format: `<Query|Mutation> "<tool>" failed: <err.message>`; m.error is the handler's text.
        assertEquals(listOf("Query \"load\" failed: connection refused", "Mutation \"save\" failed: connection refused"), errors.map { it.message })
        assertEquals(listOf("load", "save"), errors.map { it.toolName })
        val text = (s.rootInfo!!.slots[0].second[0] as OpenUISlotItem.Child).info.props.first { it.first == "text" }.second.stringOrNull()
        assertEquals("err=connection refused", text)
    }
}
