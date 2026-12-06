package com.openui.compose

import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Layout cost at the nesting budget: a 128-level element chain and 64 nested
 * row Stacks, composed and measured at 358 dp on the JVM (Robolectric).
 */
@RunWith(RobolectricTestRunner::class)
class LayoutTimingTest {
    private fun frameMs(program: String): Double {
        val session = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        session.replace(program)
        val scene = TestScene(716, 4000, Density(2f)) { NoBrowser { OpenUIView(session) } }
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
