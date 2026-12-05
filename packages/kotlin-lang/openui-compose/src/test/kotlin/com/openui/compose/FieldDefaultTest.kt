package com.openui.compose

import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray

/**
 * A field's hydrated default (react-ui useHydrateDefaultFieldValue, what `rememberOpenUIField(...,
 * default)` writes once the stream ends): stored only while the field is pristine; never an
 * onStateUpdate; nothing while streaming.
 */
class FieldDefaultTest {
    private val lib = basicLibrary()

    private class Session(source: String, streaming: Boolean, lib: OpenUILibrary, state: String? = null) {
        var updates = 0
        val s = OpenUISession(
            lib, initialState = state?.let { OpenUIStateSnapshot(OpenUIValue.fromJson(it) as OpenUIObject) },
            coroutineContext = Dispatchers.Unconfined, onStateUpdate = { updates++ },
        )
        init {
            s.append(source)
            if (!streaming) s.finish()
        }
    }

    private fun json(s: OpenUISession) = s.state.toJson()

    @Test
    fun aDefaultIsWrittenAfterTheStreamEndsAsValueWithoutAnUpdate() {
        val t = Session("root = Stack([TextContent(\"x\")])", streaming = true, lib)
        t.s.writeNamedDefault("f", "tier", OpenUIValue.of("team"))
        assertEquals("{}", json(t.s), "nothing while streaming")
        t.s.finish()
        t.s.writeNamedDefault("f", "tier", OpenUIValue.of("team"))
        t.s.writeNamedDefault(null, "plan", OpenUIArray(listOf(OpenUIValue.of("a"))))
        assertEquals("""{"f":{"tier":{"value":"team"}},"plan":{"value":["a"]}}""", json(t.s))
        assertEquals(0, t.updates, "a default is not a user edit")
    }

    @Test
    fun aDefaultNeverOverwritesAStoredValue() {
        val t = Session("root = Stack([TextContent(\"x\")])", streaming = false, lib)
        t.s.writeNamedField("f", "tier", OpenUIValue.of("starter"))
        assertEquals(1, t.updates)
        t.s.writeNamedDefault("f", "tier", OpenUIValue.of("team"))
        assertEquals("""{"f":{"tier":{"value":"starter"}}}""", json(t.s))
        // An emptied selection is a value too (React: existingValue !== undefined).
        t.s.writeNamedField("f", "tier", OpenUIValue.of(""))
        t.s.writeNamedDefault("f", "tier", OpenUIValue.of("team"))
        assertEquals("""{"f":{"tier":{"value":""}}}""", json(t.s))
        // A second default (a later effect run) keeps the first.
        val p = Session("root = Stack([TextContent(\"x\")])", streaming = false, lib)
        p.s.writeNamedDefault(null, "plan", OpenUIValue.of("x"))
        p.s.writeNamedDefault(null, "plan", OpenUIValue.of("y"))
        assertEquals("""{"plan":{"value":"x"}}""", json(p.s))
        assertEquals(0, p.updates)
    }

    @Test
    fun aRestoredValueIsNotPristine() {
        val t = Session("root = Stack([TextContent(\"x\")])", streaming = false, lib, state = """{"plan":{"value":"kept"}}""")
        t.s.writeNamedDefault(null, "plan", OpenUIValue.of("other"))
        assertEquals("""{"plan":{"value":"kept"}}""", json(t.s))
    }

    @Test
    fun aNullStoredValueIsPristineAndANullDefaultWritesNothing() {
        val t = Session("root = Stack([TextContent(\"x\")])", streaming = false, lib, state = """{"plan":null}""")
        t.s.writeNamedDefault(null, "other", OpenUIValue.NULL)
        assertEquals("""{"plan":null}""", json(t.s))
        t.s.writeNamedDefault(null, "plan", OpenUIValue.of("x"))
        assertEquals("""{"plan":{"value":"x"}}""", json(t.s))
    }
}
