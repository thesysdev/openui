package com.openui.lang

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * The evaluation budgets (MAX_EVALUATION_STEPS, MAX_EVALUATION_STRING_UNITS): programs whose work or
 * strings multiply past the node cap stop quickly with one `size-limit` error and keep what was built.
 */
class EvaluationBudgetTest {
    private val library = Library.fromJson(javaClass.getResource("/stack-input-library.json")!!.readText())

    private class Run(val tree: OpenUIElement?, val errors: List<OpenUIError>, val ms: Double)

    private fun run(program: String, results: Map<String, OpenUIValue> = emptyMap()): Run {
        val result = library.parse(program)
        val errors = ArrayList<OpenUIError>()
        val t0 = System.nanoTime()
        val tree = result.evaluateRoot(EvaluationContext(queryResults = results, reportError = { errors += it }))
        return Run(tree, errors, (System.nanoTime() - t0) / 1e6)
    }

    private fun sizeLimits(r: Run) = r.errors.filter { it.code == OpenUIErrorCode.SizeLimit }

    /**
     * A hang check, not a benchmark: without its budget each program here does millions of evaluations or
     * builds hundreds of megabytes of strings. With it a run takes well under 200 ms, but a loaded machine or
     * a cold JIT can stretch that, so the bound is generous (Swift allows 5 s in debug builds). The
     * size-limit asserts check the budget itself.
     */
    private fun assertFinishes(ms: Double) = assertTrue(ms < 5_000, "took $ms ms: the budget did not stop the work")

    @Test
    fun nestedEachStopsAtTheWorkBudget() {
        // 10^6 template evaluations (security review #3).
        val each = (1..6).fold("Input(\"x\")") { inner, i -> "@Each(l, \"v$i\", $inner)" }
        val r = run("root = Stack([$each])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n")
        assertFinishes(r.ms)
        val limits = sizeLimits(r)
        assertEquals(1, limits.size, r.errors.toString())
        assertTrue(WORK_LIMIT_MESSAGE in limits[0].message, limits[0].message)
        assertNotNull(r.tree)
    }

    @Test
    fun nestedEachOverASharedDagStopsAtTheWorkBudget() {
        // a6 has 10^6 leaves through shared arrays; walking every path with @Each is 10^6 evaluations.
        val dag = (1..6).joinToString("") { i -> "a$i = [" + List(10) { "a${i - 1}" }.joinToString(", ") + "]\n" }
        val each = (1..6).fold("Input(\"x\")") { inner, i -> "@Each(${if (i == 6) "a6" else "v${i + 1}"}, \"v$i\", $inner)" }
        val r = run("root = Stack([$each])\na0 = 1\n$dag")
        assertFinishes(r.ms)
        assertEquals(1, sizeLimits(r).size, r.errors.toString())
        assertNotNull(r.tree)
    }

    @Test
    fun manyPropsSharingOneHeavyStatementReportOnce() {
        val each = (1..5).fold("Input(\"x\")") { inner, i -> "@Each(l, \"v$i\", $inner)" }
        val props = (1..200).joinToString(", ") { "Stack([heavy])" }
        val r = run("root = Stack([$props])\nheavy = Stack([$each])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]\n")
        assertFinishes(r.ms)
        assertEquals(1, sizeLimits(r).size, r.errors.toString())
    }

    @Test
    fun stringDoublingStopsAtTheStringBudget() {
        // ~2M-unit strings built for 50 props would hold ~200 MB (security review #11).
        val chain = (1..21).joinToString("") { "s$it = s${it - 1} + s${it - 1}\n" }
        val inputs = (1..50).joinToString(", ") { "Input(s21 + \"$it\")" }
        val r = run("root = Stack([$inputs])\ns0 = \"x\"\n$chain")
        assertFinishes(r.ms)
        val limits = sizeLimits(r)
        assertEquals(1, limits.size, r.errors.toString())
        assertTrue(STRING_BUDGET_MESSAGE in limits[0].message, limits[0].message)
        assertNotNull(r.tree)
    }

    @Test
    fun largeRealDataStaysWithinTheBudgets() {
        val rows = OpenUIArray((1..2000).map { i ->
            OpenUIObject(listOf("name" to OpenUIValue.of("Item $i"), "region" to OpenUIValue.of(if (i % 2 == 0) "EU" else "US"), "amount" to OpenUIValue.of(i * 1.5)))
        })
        val r = run(
            "root = Stack(@Each(@Sort(q.rows, \"amount\", \"desc\"), \"r\", Stack([Input(r.name + \" \" + r.region, r.region + \": \" + r.amount)])))\n" +
                "q = Query(\"t\", {}, {rows: []})\n",
            mapOf("q" to OpenUIObject(listOf("rows" to rows))),
        )
        assertEquals(emptyList(), r.errors.map { it.message })
        assertEquals(2000, (r.tree!!.props["children"] as OpenUIArray).array.size)
    }

    @Test
    fun stateDefaultsShareOneBudgetPerParse() {
        val each = (1..6).fold("1") { inner, i -> "@Each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], \"v$i\", $inner)" }
        val states = (1..50).joinToString("\n") { "\$s$it = $each" }
        val t0 = System.nanoTime()
        val result = library.parse("root = Stack([])\n$states\n")
        val declarations = result.stateDeclarations
        val ms = (System.nanoTime() - t0) / 1e6
        assertFinishes(ms)
        assertEquals(50, declarations.keys.size)
        val limits = result.meta.errors.filter { it.code == OpenUIErrorCode.SizeLimit }
        assertEquals(1, limits.size, result.meta.errors.toString())
        assertTrue(WORK_LIMIT_MESSAGE in limits[0].message)
    }

    @Test
    fun callsAfterARootEvaluationShareOneBudget() {
        val each = (1..6).fold("1") { inner, i -> "@Each(l, \"v$i\", $inner)" }
        val mutations = (1..100).joinToString("\n") { "m$it = Mutation(\"save\", {a: heavy})" }
        val result = library.parse("root = Stack([])\nl = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nheavy = $each\n$mutations\n")
        val errors = ArrayList<OpenUIError>()
        result.evaluateRoot(EvaluationContext())
        val t0 = System.nanoTime()
        for (m in result.mutationStatements) result.toMutationNode(m, EvaluationContext(reportError = { errors += it }))
        val ms = (System.nanoTime() - t0) / 1e6
        assertFinishes(ms)
        assertEquals(1, errors.count { it.code == OpenUIErrorCode.SizeLimit }, errors.toString())
    }
}
