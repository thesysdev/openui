package dev.openui.compose

import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * Layout cost at the nesting budget: a 128-level element chain and 64 nested
 * row Stacks, composed, measured and drawn at 358 dp on the desktop JVM. Skipped where the
 * desktop renderer cannot load.
 */
class LayoutTimingTest {
    private fun frameMs(program: String): Double {
        val session = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        session.replace(program)
        val scene = ImageComposeScene(716, 4000, Density(2f)) { NoBrowser { OpenUIView(session) } }
        try {
            val t0 = System.nanoTime()
            scene.render()
            return (System.nanoTime() - t0) / 1e6
        } finally {
            scene.close()
        }
    }

    @Test
    fun deepTreesLayOutQuickly() {
        if (!skiaAvailable) return
        val chain = "root = " + "Card([".repeat(64) + "TextContent(\"deep\")" + "])".repeat(64)
        val rows = "root = " + "Stack([TextContent(\"x\"), ".repeat(63) + "TextContent(\"y\")" + "], \"row\")".repeat(63)
        frameMs("root = Stack([TextContent(\"warm\")])")
        for ((name, program) in listOf("element chain" to chain, "nested rows" to rows)) {
            val ms = frameMs(program)
            println("layout $name: $ms ms")
            assertTrue(ms < 2000, "$name took $ms ms")
        }
    }
}
