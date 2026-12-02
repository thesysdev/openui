package dev.openui.compose

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * A saved state that arrives after the message is shown (`rememberOpenUIState(saved)` once the app
 * has loaded `saved`) is loaded into the message, unless the user has edited it already.
 */
class LateSavedStateTest {
    private val program = "\$n = 0\nroot = Stack([TextContent(\"n \" + \$n)])"

    private fun n(s: OpenUISession) = s.state["\$n"]?.numberOrNull()

    @Test
    fun aLateStateLoadsIntoAnUneditedMessage() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        assertEquals(0.0, n(s))
        assertTrue(s.loadSavedState(OpenUIState.fromJson("""{"${'$'}n":5}""")))
        assertEquals(5.0, n(s))
    }

    @Test
    fun anEditedMessageKeepsItsEdits() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.update(program, false)
        s.writeState("\$n", OpenUIValue.of(2.0))
        assertFalse(s.loadSavedState(OpenUIState.fromJson("""{"${'$'}n":5}""")))
        assertEquals(2.0, n(s))
    }

    @Test
    fun aNewSavedValueReachesTheView() {
        if (!skiaAvailable) return
        var saved by mutableStateOf<String?>(null)
        val scene = ImageComposeScene(780, 600, Density(2f)) {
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
}
