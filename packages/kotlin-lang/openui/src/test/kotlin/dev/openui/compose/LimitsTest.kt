package dev.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Each documented limit (OpenUILimits) and the hostile inputs the adversarial suite feeds. */
class LimitsTest {
    private val lib = basicLibrary()

    private fun run(program: String, limits: OpenUILimits = OpenUILimits.Default): Pair<OpenUISession, List<OpenUIError>> {
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, limits = limits, coroutineContext = Dispatchers.Unconfined, onError = { errors = it })
        s.append(program)
        s.finish()
        return s to errors
    }

    @Test
    fun nodeBudgetHolds() {
        val items = (1..200).joinToString(",") { "\"t$it\"" }
        val (s, errors) = run("root = Stack([TagBlock([$items])])", OpenUILimits(nodes = 50))
        assertTrue(errors.any { it.code.wire == "size-limit" }, errors.toString())
        val tags = s.rootInfo!!.slots[0].second.single() as OpenUIEntry.Child
        assertTrue(tags.info.slots[0].second.size < 50)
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
        val table = (s.rootInfo!!.slots[0].second[0] as OpenUIEntry.Child).info
        val col = (table.slots[0].second[0] as OpenUIEntry.Child).info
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
        val label = (s.rootInfo!!.slots[0].second[0] as OpenUIEntry.Child).info.props.first { it.first == "text" }.second.stringOrNull()!!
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
}
