package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue

/**
 * The field's source (literal, `$variable`), rules and form are snapshot state: a child composable that
 * received the field, and is skipped because the field instance is the same, still sees a new literal.
 */
@RunWith(RobolectricTestRunner::class)
class FieldSnapshotStateTest {
    private var seen: String? = null

    @Composable
    private fun Inner(field: OpenUIField<OpenUIValue>) {
        seen = field.value.toJsString()
    }

    private val field2 = testComponent("Field2", props = listOf(OpenUIProp.string("name", required = true), OpenUIProp.string("value", bindable = true))) { ctx ->
        OpenUIComponentBody(ctx) {
            val field = rememberOpenUIField(ctx.text("name") ?: "", ctx.binding<OpenUIValue>("value", OpenUIValue.NULL, { it }, { it }))
            Inner(field)
        }
    }

    @Test
    fun aChildSeesTheLiteralAsItStreams() {
        val s = OpenUISession(OpenUILibrary(basicComponents + field2, "Stack"), coroutineContext = Dispatchers.Unconfined)
        val full = "root = Stack([Field2(\"n\", \"Hello world\")])\n"
        s.update(full.substring(0, full.indexOf("Hel") + 3), true)
        val scene = TestScene(400, 400, Density(1f)) { OpenUIView(s) }
        var t = 0L
        val frame = { t += 16_000_000; scene.render(t) }
        try {
            repeat(2) { frame() }
            assertEquals("Hel", seen)
            s.update(full, true)
            repeat(2) { frame() }
            assertEquals("Hello world", seen, "while streaming")
            s.update(full, false)
            repeat(2) { frame() }
            assertEquals("Hello world", seen, "after the stream ended")
        } finally {
            scene.close()
        }
    }
}
