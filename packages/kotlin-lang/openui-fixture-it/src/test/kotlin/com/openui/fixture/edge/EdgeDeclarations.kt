package com.openui.fixture.edge

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import com.openui.annotations.OpenUIComponent
import com.openui.fixture.edge.EOuter.Inner as EIn

/** Holds nested types. */
object EOuter {
    /** A color. */
    enum class Color { red, blue }

    /** An inner object. */
    data class Inner(val a: String)
}

/** Nested types, an import alias and a fully qualified type. */
@OpenUIComponent @Composable
public fun ENested(color: EOuter.Color, inner: EOuter.Inner, aliased: EIn? = null, full: kotlin.collections.List<kotlin.String> = emptyList()) {
    BasicText("$color ${inner.a} ${aliased?.a} $full")
}

/** Annotated parameter and a trailing comment. */
@OpenUIComponent @Composable
internal fun EAnnotated(
    @Suppress("UNUSED_PARAMETER") title: String, // the title
    /* a count */ count: Int = 2,
) { BasicText("$title $count") }

/** Swift 37's kind of ordinary declarations compile and render here: nested types, an import alias, annotated and commented parameters. */
@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner::class)
class EdgeDeclarationsTest {
    @OptIn(com.openui.lang.OpenUIInternalApi::class)
    @kotlin.test.Test
    fun ordinaryDeclarationsRender() {
        val lib = com.openui.compose.OpenUILibrary(root = ENestedComponent, components = listOf(ENestedComponent, EAnnotatedComponent))
        for ((program, text) in listOf(
            "root = ENested(\"blue\", {a: \"x\"}, {a: \"y\"}, [\"p\"])" to "blue x y [p]",
            "root = EAnnotated(\"t\")" to "t 2",
        )) {
            val session = com.openui.compose.OpenUISession(lib, coroutineContext = kotlinx.coroutines.Dispatchers.Unconfined)
            session.update(program, false)
            val scene = com.openui.compose.TestScene(400, 400, androidx.compose.ui.unit.Density(1f)) { com.openui.compose.OpenUIView(session) }
            try {
                scene.render(0); scene.render(16_000_000)
                val shown = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                    .flatMap { n -> n.config.getOrNull(androidx.compose.ui.semantics.SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
                kotlin.test.assertEquals(listOf(text), shown, session.errors.toString())
            } finally {
                scene.close()
            }
        }
    }
}
