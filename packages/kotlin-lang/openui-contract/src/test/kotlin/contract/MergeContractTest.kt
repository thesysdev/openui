package contract

import dev.openui.compose.OpenUIObject
import dev.openui.lang.mergeStatements
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory

/**
 * The `merge` scenarios (PORTING.md section 5): Kotlin's mergeStatements against react's output byte for
 * byte, and the scenarios no bucket runs (not applicable natively).
 */
class MergeContractTest {
    @TestFactory
    fun merge(): List<DynamicTest> {
        if (Contract.dir == null) return listOf(DynamicTest.dynamicTest("contract dir missing") { assumeTrue(false) })
        val merges = Contract.scenarios.values.filter { it["merge"] != null }
        return merges.map { scn ->
            val id = scn["id"]!!.stringOrNull()!!
            DynamicTest.dynamicTest(id) {
                val m = scn["merge"] as OpenUIObject
                val react = Contract.react(id)
                val diffs = ArrayList<String>()
                val out = runCatching { mergeStatements(m["existing"]!!.stringOrNull()!!, m["patch"]!!.stringOrNull()!!, m["rootId"]?.stringOrNull() ?: "root") }
                val threw = react["threw"]?.stringOrNull()
                when {
                    threw != null && out.isSuccess -> diffs.add("react threw \"$threw\"; kotlin returned ${out.getOrNull()}")
                    threw == null && out.isFailure -> diffs.add("kotlin threw ${out.exceptionOrNull()}")
                    threw == null && out.getOrNull() != react["output"]?.stringOrNull() ->
                        diffs.add("output: react ${j(react["output"]?.stringOrNull()).toJson()} vs kotlin ${j(out.getOrNull()).toJson()}")
                }
                val verdict = when { id in Contract.quirks -> "QUIRK"; diffs.isEmpty() -> "PASS"; else -> "FAIL" }
                Contract.write(id, scn["area"]?.stringOrNull() ?: "", verdict, diffs, emptyList())
                if (verdict == "FAIL") throw AssertionError("$id: " + diffs.joinToString("\n  ", "\n  "))
            }
        } + Contract.notApplicable.keys.filter { id -> Contract.scenarios[id]?.get("library") != null && id == "errors-render-error" }.map { id ->
            DynamicTest.dynamicTest(id) { Contract.write(id, Contract.scenarios[id]!!["area"]?.stringOrNull() ?: "", "N/A", emptyList(), listOf(Contract.notApplicable[id]!!)) }
        }
    }
}
