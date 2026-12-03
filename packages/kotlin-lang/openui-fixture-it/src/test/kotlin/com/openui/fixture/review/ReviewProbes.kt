package com.openui.fixture.review

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.compose.OpenUIChildren
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIValue
import com.openui.compose.OpenUIView
import com.openui.compose.rememberOpenUIState
import kotlin.test.Test
import kotlin.test.assertEquals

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

/** Echoes its argument's type. */
@OpenUIFunction
fun rvKind(v: OpenUIValue? = null): String = if (v == null) "absent" else if (v.isNull) "null" else "value"

class ReviewProbes {
    private fun available(): Boolean = runCatching { org.jetbrains.skiko.Library.load() }.isSuccess
    private val lib = OpenUILibrary(root = RvListComponent, components = listOf(RvListComponent, RvShowComponent, RvTagComponent), functions = listOf(RvKindFunction))

    var errors: List<com.openui.compose.OpenUIError> = emptyList()
    private fun drawn(program: String): List<String> {
        val scene = ImageComposeScene(400, 800, Density(1f)) { OpenUIView(program, false, lib, state = rememberOpenUIState(), onError = { errors = it }) }
        try {
            scene.render(0); scene.render(16_000_000); scene.render(32_000_000)
            return scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
        } finally {
            scene.close()
        }
    }

    @Test
    fun aNestedUnionKeepsEveryCase() {
        if (!available()) return
        val shown = drawn("root = RvList([RvShow(\"hi\"), RvShow(2), RvShow(RvTag(\"t\"))])")
        assertEquals(listOf("text:hi", "num:2.0", "tagcase:t"), shown.filter { it.startsWith("text:") || it.startsWith("num:") || it.startsWith("tagcase:") }, shown.toString() + errors + lib.specJson)
    }

    @Test
    fun aChildThatDrawsNothingHasNoHandle() {
        if (!available()) return
        val shown = drawn("root = RvList([RvTag(\"a\"), RvTag(\$missing), RvTag(\"c\")])")
        assertEquals("kids:a,-,c", shown.single { it.startsWith("kids:") })
    }

    @Test
    fun aNullOrAbsentAnyArgumentIsAbsentAsLangCoreHandsItOver() {
        if (!available()) return
        // lang-core callArgs deletes a null argument that is not required, so the function sees it absent.
        val shown = drawn("root = RvList([RvTag(@RvKind(null)), RvTag(@RvKind()), RvTag(@RvKind(1))])")
        assertEquals("kids:absent,absent,value", shown.single { it.startsWith("kids:") })
    }
}
