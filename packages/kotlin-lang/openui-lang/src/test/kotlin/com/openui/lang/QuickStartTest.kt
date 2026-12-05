package com.openui.lang

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** The README quick start (KDoc on [Library]), run against a two-component library (Stack, Input). */
class QuickStartTest {
    private val specJson = javaClass.getResource("/stack-input-library.json")!!.readText()

    @Test
    fun quickStartParsesBindsAndMerges() {
        val library = Library.fromJson(specJson, functions = mapOf("Upper" to OpenUIFunctionImpl { a ->
            val t = a["text"]; OpenUIValue.of(if (t == null || t.isNull) "" else t.toJsString().uppercase()) }))
        assertEquals("Stack", library.rootName)

        var frames = 0
        val stream = library.stream()
        for (delta in listOf("\$name = \"\"\n", "root = Input(\"name\", \"Your name\", ", "\"text\", {}, \$name)\n")) {
            if (stream.push(delta).hasRoot) frames++
        }
        val result = stream.finish()
        assertTrue(frames >= 1, "no partial frame had a root")

        val store = Store().apply { initialize(result.stateDeclarations, OpenUIObject.Empty) }
        val errors = ArrayList<OpenUIError>()
        val tree = result.evaluateRoot(EvaluationContext(state = store.snapshot, reportError = { errors += it }))
        assertNotNull(tree)
        assertEquals(emptyList(), errors.map { it.message })

        val binding = tree.props["value"] as? ReactiveAssign
        assertNotNull(binding, "the value prop is not a \$binding")
        store.set(binding.target, result.setValue(binding, OpenUIValue.of("typed"), EvaluationContext(store.snapshot)))
        assertTrue("typed" in store.snapshot.toJson(), store.snapshot.toJson())

        val edited = library.parse(mergeStatements("root = Stack([a])\na = Input(\"x\")\n", "a = Input(\"y\")\n"))
        assertTrue(edited.hasRoot)
    }
}
