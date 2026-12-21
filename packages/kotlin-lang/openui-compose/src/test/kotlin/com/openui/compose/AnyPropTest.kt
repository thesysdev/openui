package com.openui.compose

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIInternalApi

/**
 * A component inside the objects of a prop whose type holds `any` (a list of `OpenUIValue`, an optional
 * `OpenUIValue`, a map of them), not only a bare `OpenUIValue`, is mounted, so OpenUIValueContent draws it there
 * (react-lang renderNode draws an element anywhere in a value).
 */
@OptIn(OpenUIInternalApi::class)
@RunWith(RobolectricTestRunner::class)
class AnyPropTest {
    private val drawn = ArrayList<String>()
    private val tag = testComponent("Tag", props = listOf(OpenUIProp.string("label", required = true))) { ctx -> drawn.add(ctx.string("label") ?: "?") }

    private fun holder(type: OpenUIPropType) = testComponent("Holder", props = listOf(OpenUIProp.of("items", type, required = true))) { ctx ->
        val first = (ctx.value("items") as? OpenUIArray)?.items?.firstOrNull() as? OpenUIObject
        OpenUIComponentBody(ctx) { Column { first?.get("label")?.let { OpenUIValueContent(it) } } }
    }

    private fun draws(type: OpenUIPropType): List<String> {
        drawn.clear()
        val s = OpenUISession(OpenUILibrary(listOf(holder(type), tag), "Holder"), coroutineContext = Dispatchers.Unconfined)
        val scene = TestScene(200, 200, Density(1f)) { OpenUIView(s) }
        try {
            s.update("root = Holder([{label: Tag(\"x\")}])", false)
            repeat(3) { scene.render(16_000_000L * (it + 1)) }
        } finally { scene.close(); s.deactivate() }
        return drawn.distinct()
    }

    @Test fun anAnyProp() = assertEquals(listOf("x"), draws(OpenUIPropType.AnyValue))
    @Test fun aListOfAny() = assertEquals(listOf("x"), draws(OpenUIPropType.ArrayOf(OpenUIPropType.AnyValue)))
    @Test fun anOptionalAny() = assertEquals(listOf("x"), draws(OpenUIPropType.Nullable(OpenUIPropType.AnyValue)))
}
