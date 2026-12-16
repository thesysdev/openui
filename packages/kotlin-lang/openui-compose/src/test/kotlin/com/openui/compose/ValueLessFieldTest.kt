package com.openui.compose

import androidx.compose.ui.unit.Density
import com.openui.compose.runtime.Fields
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIInternalApi

/**
 * A field without a value prop (`rememberOpenUIField(name, rules, default)`, react-ui Chips and
 * OptionCards: useStateField(name) + useHydrateDefaultFieldValue), `OpenUIField.validate()`
 * and `OpenUIActionPlan.validatesForm`.
 */
@OptIn(OpenUIInternalApi::class)
@RunWith(RobolectricTestRunner::class)
class ValueLessFieldTest {
    private val picks = HashMap<String, OpenUIField<OpenUIValue>>()

    /** Like a typed `Pick(name: String, defaultValue: String? = null, rules: OpenUIRules? = null)` that calls the value-less field. */
    private val pick = testComponent("Pick", props = listOf(
        OpenUIProp.string("name", required = true), OpenUIProp.string("defaultValue"), OpenUIProp.of("rules", OpenUIRules.type),
    )) { ctx ->
        OpenUIComponentBody(ctx) {
            val name = ctx.string("name") ?: ""
            picks[name] = rememberOpenUIField(name, rules = OpenUIRules.of(ctx.value("rules")), default = ctx.value("defaultValue").takeUnless { it.isNull })
        }
    }

    private val lib = OpenUILibrary(basicComponents + pick, "Stack")

    private fun shown(s: OpenUISession, block: (frame: () -> Unit) -> Unit) {
        val scene = TestScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        val frame: () -> Unit = { t += 16_000_000; scene.render(t) }
        try { frame(); block(frame) } finally { scene.close() }
    }

    private fun stored(s: OpenUISession, name: String): OpenUIValue? = Fields.readNamed(s.store, null, name, null)

    @Test
    fun theDefaultIsShownWhileStreamingThenStoredOnceWithoutAnUpdate() {
        var updates = 0
        val s = OpenUISession(lib, onStateUpdate = { updates++ }, coroutineContext = Dispatchers.Unconfined)
        val program = "root = Stack([Pick(\"size\", \"m\")])"
        s.update(program, true)
        shown(s) { frame ->
            val f = picks.getValue("size")
            assertEquals(OpenUIValue.of("m"), f.value, "the default is shown while streaming")
            assertNull(stored(s, "size"), "nothing is written while streaming")
            s.update(program, false)
            frame(); frame()
            assertEquals(OpenUIValue.of("m"), stored(s, "size"), "hydrated once the stream ended")
            assertEquals(0, updates, "hydration is not a user edit")
            f.value = OpenUIValue.NULL
            frame()
            assertEquals(OpenUIValue.NULL, f.value, "a cleared selection stays cleared: the default never comes back")
            assertEquals(1, updates)
        }
    }

    @Test
    fun aStoredValueIsNeverOverwritten() {
        val initial = OpenUIStateSnapshot.fromJson("""{"size": {"value": "l"}}""")
        val s = OpenUISession(lib, initialState = initial, coroutineContext = Dispatchers.Unconfined).also { it.update("root = Stack([Pick(\"size\", \"m\")])", false) }
        shown(s) { frame ->
            frame()
            assertEquals(OpenUIValue.of("l"), picks.getValue("size").value)
            assertEquals(OpenUIValue.of("l"), stored(s, "size"))
        }
    }

    @Test
    fun validateShowsAndClearsTheErrorNowInAForm() {
        val group = testComponent("Group", props = listOf(OpenUIProp.string("name", required = true), OpenUIProp.children("children", required = true))) { ctx ->
            OpenUIComponentBody(ctx) { OpenUIForm(ctx.string("name") ?: "") { ctx.Children("children") } }
        }
        val s = OpenUISession(OpenUILibrary(basicComponents + pick + group, "Stack"), coroutineContext = Dispatchers.Unconfined)
            .also { it.update("root = Stack([Group(\"f\", [Pick(\"size\", null, {required: true})])])", false) }
        shown(s) { frame ->
            val f = picks.getValue("size")
            f.validate()
            frame()
            assertEquals("This field is required", f.error)
            f.value = OpenUIValue.of("s")
            f.validate()
            frame()
            assertNull(f.error)
        }
    }
}
