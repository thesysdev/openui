package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import com.openui.lang.OpenUIError

/**
 * The session's safety net around the parser and the evaluator (react-lang useOpenUIState): an exception
 * is reported as `parse-exception` (react-lang: no result, nothing shown) or `runtime-error` (the last good
 * tree stays shown).
 */
class ParseSafetyNetTest {
    private val lib = basicLibrary()
    private val program = "root = Stack([TextContent(\"Hi\")])"

    @Test
    fun aParserExceptionIsReportedAndLeavesNoResult() {
        var errors: List<OpenUIError> = emptyList()
        val s = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onError = { errors = it })
        s.update(program, false)
        assertNotNull(s.rootInfo)
        s.transaction {
            s.parseSafely { throw IllegalStateException("boom") }
            s.requestRefresh()
        }
        // react-lang useOpenUIState: the parse result is null, so nothing renders; parse-exception alone is
        // reported (no parse-failed beside it).
        assertNull(s.result)
        assertNull(s.rootInfo)
        val e = errors.single()
        assertEquals(ErrorCode.ParseException, e.code)
        assertEquals(ErrorSource.Parser, e.source)
        assertEquals("Parser crashed: boom", e.message)
        // The next good parse clears it.
        s.replace("root = Stack([TextContent(\"Bye\")])")
        assertNotNull(s.rootInfo)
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
