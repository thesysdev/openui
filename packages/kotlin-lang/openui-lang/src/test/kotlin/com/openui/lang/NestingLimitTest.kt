package com.openui.lang

import java.util.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.fail

/**
 * Past the nesting limit the parser skips the region; a closer, `,` or `:` that ends the region must still
 * be consumed by the enclosing argument list, as lang-core's `parsePrefix` (`default: pos++`) does.
 */
class NestingLimitTest {
    private val library = Library.fromJson(javaClass.getResource("/stack-input-library.json")!!.readText())

    /** Runs [work] on a daemon thread; fails if it does not return within [ms] or throws. */
    private fun <T> within(ms: Long, work: () -> T): T {
        var result: Result<T>? = null
        val t = Thread { result = runCatching(work) }.apply { isDaemon = true; start() }
        t.join(ms)
        if (t.isAlive) fail("still running after $ms ms")
        return result!!.getOrThrow()
    }

    @Test
    fun aForeignCloserAtTheLimitInsideACallEnds() {
        // lang-core: 1 statement (the unclosed bracket swallows the root line), no root.
        val src = "x = " + "[".repeat(127) + "Stack(]\nroot = Stack([])\n"
        val parsed = within(5_000) { library.parse(src) }
        assertEquals(1, parsed.meta.statementCount)
        assertFalse(parsed.hasRoot)
        val streamed = within(5_000) { library.stream().push(src) }
        assertEquals(1, streamed.meta.statementCount)
    }

    @Test
    fun aForeignCloserAtTheLimitInsideAnArrayEnds() {
        val src = "x = " + "[".repeat(127) + "[)\nroot = Stack([])\n"
        val parsed = within(5_000) { library.parse(src) }
        assertEquals(1, parsed.meta.statementCount)
        assertFalse(parsed.hasRoot)
    }

    @Test
    fun programsBuiltAroundTheLimitAlwaysFinish() {
        val pieces = listOf("[", "]", "(", ")", "{", "}", "{a: ", ",", ":", "?", "Stack(", "Stack([", "@Each(", "-", "!", "1", "x", " + ", ".a", "[0]")
        val rnd = Random(11)
        within(60_000) {
            repeat(3_000) {
                val sb = StringBuilder("x = ")
                val kinds = List(1 + rnd.nextInt(3)) { pieces[rnd.nextInt(pieces.size)] }
                repeat(120 + rnd.nextInt(16)) { sb.append(kinds[rnd.nextInt(kinds.size)]) }
                repeat(rnd.nextInt(8)) { sb.append(pieces[rnd.nextInt(pieces.size)]) }
                sb.append("\nroot = Stack([])\n")
                library.parse(sb.toString()).evaluateRoot(EvaluationContext())
            }
        }
    }
}
