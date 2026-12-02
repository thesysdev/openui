package dev.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * The session's safety net around the parser and the evaluator (react-lang useOpenUIState): an exception
 * is reported as `parse-exception` or `runtime-error` and the last good result stays shown.
 */
class ParseSafetyNetTest {
    private val lib = basicLibrary()
    private val program = "root = Stack([TextContent(\"Hi\")])"

    @Test
    fun aParserExceptionIsReportedAndTheLastResultStays() {
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onError = { errors = it })
        s.update(program, false)
        val good = s.result
        val root = assertNotNull(s.rootInfo)
        s.transaction {
            s.parseSafely { throw IllegalStateException("boom") }
            s.requestRefresh()
        }
        assertSame(good, s.result)
        assertSame(root, s.rootInfo)
        val e = errors.single { it.code == ErrorCode.ParseException }
        assertEquals(ErrorSource.Parser, e.source)
        assertEquals("Parser crashed: boom", e.message)
        // The next good parse clears it.
        s.replace("root = Stack([TextContent(\"Bye\")])")
        assertTrue(errors.none { it.code == ErrorCode.ParseException }, errors.toString())
    }

    @Test
    fun anEvaluationExceptionIsReportedAndTheLastTreeStays() {
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        val good = s.evaluateSafely(null) { s.result!!.evaluateRoot(s.context(null)) }
        assertNotNull(good)
        val errors = ArrayList<OpenUIError>()
        val kept = s.evaluateSafely(errors) { throw IllegalStateException("bad") }
        assertNotNull(kept)
        assertEquals(ErrorCode.RuntimeError, errors.single().code)
        assertEquals("Prop evaluation failed: bad", errors.single().message)
    }
}
