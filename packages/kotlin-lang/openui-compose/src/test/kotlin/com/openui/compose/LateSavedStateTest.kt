package com.openui.compose

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue

/**
 * A saved state that arrives after the message is shown (`rememberOpenUIState(saved)` once the app
 * has loaded `saved`) is loaded into the message, unless the user has edited it already.
 */
@RunWith(RobolectricTestRunner::class)
class LateSavedStateTest {
    private val program = "\$n = 0\nroot = Stack([TextContent(\"n \" + \$n)])"

    private fun n(s: OpenUISession) = s.state["\$n"]?.numberOrNull()

    @Test
    fun aLateStateLoadsIntoAnUneditedMessage() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        assertEquals(0.0, n(s))
        assertTrue(s.loadSavedState(OpenUIStateSnapshot.fromJson("""{"${'$'}n":5}""")))
        assertEquals(5.0, n(s))
    }

    @Test
    fun anEditedMessageKeepsItsEdits() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        s.writeState("\$n", OpenUIValue.of(2.0))
        assertFalse(s.loadSavedState(OpenUIStateSnapshot.fromJson("""{"${'$'}n":5}""")))
        assertEquals(2.0, n(s))
    }

    @Test
    fun aNewSavedValueReachesTheView() {
        var saved by mutableStateOf<String?>(null)
        val scene = TestScene(780, 600, Density(2f)) {
            NoBrowser { OpenUIView(source = program, isStreaming = false, library = basicLibrary(), state = rememberOpenUIState(saved)) }
        }
        try {
            var t = 0L
            fun frames() = repeat(3) { t += 16_000_000; scene.render(t) }
            fun texts() = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
                .flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { x -> x.text } }
            frames()
            assertTrue("n 0" in texts(), texts().toString())
            saved = """{"${'$'}n":7}"""
            frames()
            assertTrue("n 7" in texts(), texts().toString())
        } finally {
            scene.close()
        }
    }

    /** The app persists every change and passes it back (a new holder per edit): the edits stay (review claim on rememberOpenUIState). */
    @Test
    fun savingEveryEditBackDoesNotResetTheMessage() {
        val program = "\$n = 0\nroot = Stack([TextContent(\"n \" + \$n), Button(\"inc\", Action([@Set(\$n, \$n + 1)]))])"
        var saved by mutableStateOf<String?>(null)
        val scene = TestScene(780, 600, Density(2f)) {
            NoBrowser {
                OpenUIView(source = program, isStreaming = false, library = basicLibrary(), state = rememberOpenUIState(saved),
                    onStateUpdate = { saved = it.toJson() })
            }
        }
        try {
            var t = 0L
            fun frames() = repeat(3) { t += 16_000_000; scene.render(t) }
            fun nodes() = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
            fun texts() = nodes().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty().map { x -> x.text } }
            fun click() {
                nodes().first { it.config.getOrNull(OpenUISemantics.PressLabel) == "inc" }.config.getOrNull(SemanticsActions.OnClick)!!.action!!.invoke()
                frames()
            }
            frames()
            click(); click(); click()
            assertTrue("n 3" in texts(), texts().toString())
            assertEquals("""{"${'$'}n":3}""", saved)
        } finally {
            scene.close()
        }
    }
}
