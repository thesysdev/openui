package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIArray
import com.openui.compose.OpenUILibrary
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * What the model sees equals upstream's: the spec of `OpenUILibrary.IntelligentUI` against
 * fixtures/expected-spec.json (upstream's `library.toSpec()` without YouTube and HtmlView, written by
 * fixtures/reference.mjs), compared as JSON values (object key order aside).
 */
@RunWith(RobolectricTestRunner::class)
class SpecParityTest {
    private val expected = OpenUIValue.fromJson(javaClass.getResource("/fixtures/expected-spec.json")!!.readText()) as OpenUIObject
    private val ours = OpenUIValue.fromJson(OpenUILibrary.IntelligentUI.specJson) as OpenUIObject

    /** JSON text with every object's keys sorted, so equal values print the same; `id` (zod 4 writes one per `$defs` entry, the prompt never reads it) left out. */
    private fun canonical(v: OpenUIValue): String = when (v) {
        is OpenUIObject -> v.keys.filter { it != "id" }.sorted().joinToString(",", "{", "}") { OpenUIValue.of(it).toJson() + ":" + canonical(v[it]!!) }
        is OpenUIArray -> v.items.joinToString(",", "[", "]") { canonical(it) }
        else -> v.toJson()
    }

    private fun OpenUIObject.obj(key: String): OpenUIObject = (this[key] as? OpenUIObject) ?: OpenUIObject.of()

    /** Every difference of one section (`components`, `functions`, the schema's `$defs`), one entry per name. */
    private fun differences(section: String, theirs: OpenUIObject, mine: OpenUIObject): List<String> {
        val out = ArrayList<String>()
        for (name in theirs.keys) {
            val a = theirs[name]!!
            val b = mine[name]
            if (b == null) out.add("$section.$name: missing")
            else if (canonical(a) != canonical(b)) out.add("$section.$name\n  upstream: ${canonical(a)}\n  ours:     ${canonical(b)}")
        }
        for (name in mine.keys) if (theirs[name] == null) out.add("$section.$name: not in upstream")
        return out
    }

    private fun assertNone(diff: List<String>) = assertEquals(emptyList(), diff, "\n" + diff.joinToString("\n"))

    @Test
    fun everyComponentHasUpstreamsSignatureAndDescription() =
        assertNone(differences("components", expected.obj("components"), ours.obj("components")))

    @Test
    fun everyFunctionHasUpstreamsSignatureAndDescription() =
        assertNone(differences("functions", expected.obj("functions"), ours.obj("functions")))

    @Test
    fun everySchemaDefinitionIsUpstreams() =
        assertNone(differences("\$defs", expected.obj("schema").obj("\$defs"), ours.obj("schema").obj("\$defs")))

    /** Root, groups and notes, the order of the components, and everything else in the spec. */
    @Test
    fun theWholeSpecIsUpstreams() {
        assertEquals(expected.obj("components").keys.toList(), ours.obj("components").keys.toList())
        assertEquals(canonical(expected["componentGroups"]!!), canonical(ours["componentGroups"]!!))
        assertEquals(canonical(expected), canonical(ours))
    }
}
