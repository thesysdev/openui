package com.openui.compose

import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.unit.Density
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame
import kotlin.test.assertTrue
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIInternalApi

/**
 * `OpenUIView(tools = openUITools { ... }, actions = openUIActions { ... })` written inline: a new
 * object on every recomposition reaches no reader (the session keeps one provider), and the handler
 * that runs is the latest one (rememberUpdatedState).
 */
@OptIn(OpenUIInternalApi::class)
@RunWith(RobolectricTestRunner::class)
class LatestHandlersTest {
    private val pressed = ArrayList<String>()
    private val lib = OpenUILibrary(basicComponents, "Stack", actions = listOf(TestCopyAction))

    @Test
    fun inlineToolsAndActionsAreHeldWithTheirLatestValue() {
        val generation = mutableIntStateOf(0)
        var session: OpenUISession? = null
        val providers = ArrayList<OpenUIToolProvider?>()
        val scene = TestScene(200, 200, Density(1f)) {
            val g = generation.intValue
            val s = rememberOpenUISession(
                lib,
                tools = openUITools { tool("echo") { "v$g" } },
                actions = openUIActions { on(TestCopyAction) { pressed.add("${it.text}@$g") } },
            )
            session = s
            providers.add(s.tools)
        }
        try {
            var t = 0L
            fun frames() = repeat(2) { t += 16_000_000; scene.render(t) }
            frames()
            generation.intValue = 1
            frames()
            generation.intValue = 2
            frames()
            assertTrue(providers.size >= 3, providers.toString())
            for (p in providers) assertSame(providers.first(), p, "one provider object for the session's life")
            val s = session!!
            kotlinx.coroutines.runBlocking { assertEquals("\"v2\"", s.tools!!.call("echo", OpenUIObject.Empty).toJson(), "the latest tools answer") }
            s.queueAction(OpenUIActionEvent.Custom("TestCopy", OpenUIObject.of("text" to OpenUIValue.of("hi")), null, null))
            s.transaction { }
            frames()
            assertEquals(listOf("hi@2"), pressed, "the latest action handler runs")
        } finally { scene.close() }
    }
}
