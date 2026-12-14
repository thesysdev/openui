package com.openui.compose

import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** QA findings shared with the Swift renderer: rule order (63, Swift 38), query responses (Swift 30), refresh intervals (Swift 31). */
@RunWith(RobolectricTestRunner::class)
class SwiftQaParityTest {
    private val lib = basicLibrary()

    private fun text(s: OpenUISession): String? = s.rootInfo?.props?.firstOrNull { it.first == "text" }?.second?.stringOrNull()

    /** The first failing rule is the first one written, as react-ui checks `Object.entries(rules)`. */
    @Test
    fun rulesAreCheckedInTheOrderWritten() {
        fun first(vararg rules: Pair<String, OpenUIValue>, value: String = "ab") =
            validateFieldRules(OpenUIValue.of(value), OpenUIRules.valueOf(OpenUIRules.of(OpenUIObject.of(*rules))))
        assertEquals("Must be at least 5 characters", first("minLength" to OpenUIValue.of(5.0), "email" to OpenUIValue.of(true)))
        assertEquals("Please enter a valid email", first("email" to OpenUIValue.of(true), "minLength" to OpenUIValue.of(5.0)))
        assertEquals("Invalid format", first("pattern" to OpenUIValue.of("^[0-9]+$"), "minLength" to OpenUIValue.of(5.0)))
    }

    /** Arguments a -> b -> a while the first answer for a is slow: the screen ends on the latest answer for a. */
    @Test
    fun aSlowOlderResponseDoesNotOverwriteANewerOne() {
        val dispatcher = StandardTestDispatcher()
        val slow = CompletableDeferred<Unit>()
        var calls = 0
        val tools = OpenUIToolProvider { _, args ->
            val n = ++calls
            val q = (args as OpenUIObject)["q"]!!.stringOrNull()!!
            if (n == 1) slow.await()
            OpenUIObject.of("v" to OpenUIValue.of("$q#$n"))
        }
        val s = OpenUISession(lib, tools, coroutineContext = dispatcher)
        s.replace("\$q = \"a\"\nr = Query(\"search\", {q: \$q}, {v: \"\"})\nroot = TextContent(\"v=\" + r.v)")
        dispatcher.scheduler.runCurrent()
        s.writeState("\$q", OpenUIValue.of("b")); dispatcher.scheduler.runCurrent()
        assertEquals("v=b#2", text(s))
        s.writeState("\$q", OpenUIValue.of("a")); dispatcher.scheduler.runCurrent()
        slow.complete(Unit); dispatcher.scheduler.runCurrent()
        dispatcher.scheduler.advanceUntilIdle()
        val last = if (calls >= 3) "a#$calls" else "a#1"
        assertEquals("v=$last", text(s), "calls $calls")
        s.deactivate()
    }

    /** A huge interval polls at most every 2,147,483 s (no overflow, no busy loop); NaN or a negative one is reported. */
    @Test
    fun refreshIntervalsAreClampedOrReported() {
        val dispatcher = StandardTestDispatcher()
        var calls = 0
        val s = OpenUISession(lib, OpenUIToolProvider { _, _ -> calls++; OpenUIValue.of(1) }, coroutineContext = dispatcher)
        s.replace("root = Stack([TextContent(\"x\" + q + n + m)])\nq = Query(\"t\", {}, 0, 1e19)\nn = Query(\"u\", {}, 0, -5)\nm = Query(\"w\", {}, 0, 0)")
        dispatcher.scheduler.advanceTimeBy(10_000)
        dispatcher.scheduler.runCurrent()
        assertEquals(3, calls, "each fetched once, none polls yet")
        dispatcher.scheduler.advanceTimeBy(2_147_483_000L)
        dispatcher.scheduler.runCurrent()
        assertEquals(4, calls, "the huge one polls at the cap")
        val reported = s.errors.filter { it.code.wire == "runtime-error" && it.statementId == "n" }
        assertEquals(1, reported.size, s.errors.toString())
        assertTrue("refreshInterval" in reported[0].message)
        assertTrue(s.errors.none { it.statementId == "q" || it.statementId == "m" }, s.errors.toString())
        s.deactivate()
    }

    /** Swift 29: an edit that adds a form above a filled one keeps its values (state is keyed by form name, not position). */
    @OptIn(com.openui.lang.OpenUIInternalApi::class)
    @Test
    fun anEditAddingAFormAboveKeepsTheFilledForm() {
        fun form(n: String) = "Form(\"$n\", Buttons([Button(\"Send $n\")]), [FormControl(\"Name\", Input(\"name\"))])"
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined)
        s.update("root = Stack([${form("b")}])", false)
        val scene = TestScene(780, 900, Density(2f)) { OpenUIView(s) }
        try {
            var t = 0L
            fun frames() = repeat(3) { t += 16_000_000; scene.render(t) }
            fun fields() = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .filter { it.config.getOrNull(OpenUISemantics.FieldName) == "name" }
                .map { it.config.getOrNull(SemanticsProperties.EditableText)?.text }
            frames()
            s.writeNamedField("b", "name", OpenUIValue.of("Bob")); frames()
            assertEquals(listOf("Bob"), fields())
            s.replace("root = Stack([${form("a")}, ${form("b")}])"); frames()
            assertEquals(listOf("", "Bob"), fields())
        } finally {
            scene.close()
        }
    }
}
