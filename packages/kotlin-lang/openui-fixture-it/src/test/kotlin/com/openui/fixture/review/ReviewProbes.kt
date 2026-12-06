package com.openui.fixture.review

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.compose.OpenUIChildren
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUISession
import com.openui.compose.OpenUIView
import com.openui.compose.openUITools
import com.openui.compose.TestScene
import kotlin.test.Test
import kotlinx.coroutines.Dispatchers
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIInternalApi
import com.openui.lang.OpenUIValue

/** A component (for the probes below). */
@OpenUIComponent
@Composable
fun RvTag(label: String) { BasicText("tag:$label") }

/** A union of a component and a value. */
sealed interface RvInner {
    @JvmInline value class Tag(val v: RvTagComponent) : RvInner
    @JvmInline value class Text(val v: String) : RvInner
}

/** A union holding a union. */
sealed interface RvOuter {
    @JvmInline value class Inner(val v: RvInner) : RvOuter
    @JvmInline value class Num(val v: Double) : RvOuter
}

/** Shows which case it got. */
@OpenUIComponent
@Composable
fun RvShow(item: RvOuter) {
    val s = when (item) {
        is RvOuter.Num -> "num:${item.v}"
        is RvOuter.Inner -> when (val i = item.v) { is RvInner.Text -> "text:${i.v}"; is RvInner.Tag -> "tagcase:${i.v.label}" }
    }
    BasicText(s)
}

/** Lists what its children read as RvTag. */
@OpenUIComponent
@Composable
fun RvList(children: OpenUIChildren) {
    Column {
        BasicText("kids:" + children.joinToString(",") { c -> c.component(RvTagComponent)?.label ?: "-" })
        children()
    }
}

/** Lists its typed children (the README quick start's Screen). */
@OpenUIComponent
@Composable
fun RvCards(children: List<RvTagComponent>) {
    Column {
        BasicText("cards:" + children.joinToString(",") { it.label })
        children.forEach { it() }
    }
}

/** Echoes its argument's type. */
@OpenUIFunction
fun rvKind(v: OpenUIValue? = null): String = if (v == null) "absent" else if (v.isNull) "null" else "value"

@RunWith(RobolectricTestRunner::class)
class ReviewProbes {
    private val lib = OpenUILibrary(root = RvListComponent, components = listOf(RvListComponent, RvShowComponent, RvTagComponent, RvCardsComponent),
        functions = listOf(RvKindFunction))
    private val tools = openUITools { tool("find_tags") { listOf(mapOf("label" to "x"), mapOf("label" to "y")) } }

    var errors: List<com.openui.lang.OpenUIError> = emptyList()
    @OptIn(OpenUIInternalApi::class)
    private fun drawn(program: String, isStreaming: Boolean = false): List<String> {
        val session = OpenUISession(lib, tools, onError = { errors = it }, coroutineContext = Dispatchers.Unconfined)
        session.update(program, isStreaming)
        val scene = TestScene(400, 800, Density(1f)) { OpenUIView(session) }
        try {
            scene.render(0); scene.render(16_000_000); scene.render(32_000_000); scene.render(48_000_000)
            return scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
        } finally {
            scene.close()
        }
    }

    @Test
    fun aNestedUnionKeepsEveryCase() {
        val shown = drawn("root = RvList([RvShow(\"hi\"), RvShow(2), RvShow(RvTag(\"t\"))])")
        assertEquals(listOf("text:hi", "num:2.0", "tagcase:t"), shown.filter { it.startsWith("text:") || it.startsWith("num:") || it.startsWith("tagcase:") }, shown.toString() + errors + lib.specJson)
    }

    @Test
    fun aChildThatDrawsNothingHasNoHandle() {
        val shown = drawn("root = RvList([RvTag(\"a\"), RvTag(\$missing), RvTag(\"c\")])")
        assertEquals("kids:a,-,c", shown.single { it.startsWith("kids:") })
    }

    @Test
    fun aNullOrAbsentAnyArgumentIsAbsentAsLangCoreHandsItOver() {
        // lang-core callArgs deletes a null argument that is not required, so the function sees it absent.
        val shown = drawn("root = RvList([RvTag(@RvKind(null)), RvTag(@RvKind()), RvTag(@RvKind(1))])")
        assertEquals("kids:absent,absent,value", shown.single { it.startsWith("kids:") })
    }

    // react-lang renders a nested array in place (renderDeep), so `[list]` with `list` an @Each draws its items.
    @Test
    fun anEachInsideATypedChildrenListDrawsItsItems() {
        val each = "q = Query(\"find_tags\", {}, [])\nlist = @Each(q, \"t\", RvTag(t.label))\n"
        assertEquals("cards:x,y", drawn(each + "root = RvCards(list)").single { it.startsWith("cards:") }, errors.toString())
        assertEquals("cards:x,y", drawn(each + "root = RvCards([list])").single { it.startsWith("cards:") }, errors.toString())
        assertEquals("cards:a,x,y,y,x", drawn(each +
            "root = RvCards([RvTag(\"a\"), list, @Each([\"y\", \"x\"], \"v\", RvTag(v))])").single { it.startsWith("cards:") })
        assertEquals("cards:a", drawn(each + "root = RvCards([RvTag(\"a\"), list])", isStreaming = true).single { it.startsWith("cards:") })
        assertEquals(emptyList(), errors)
    }
}
