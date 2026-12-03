package com.openui.fixture.nestedlist

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIError
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIRender
import com.openui.compose.OpenUIValue
import com.openui.compose.OpenUIView
import kotlin.test.Test
import kotlin.test.assertEquals

// A list of a named any type (OIU's `Node = tagSchemaId(z.any(), "Node")`), against react-lang.

/** Anything a column holds, printed by name. */
@OpenUIName("Node")
sealed interface AnyNode {
    @JvmInline value class Any(val v: OpenUIValue) : AnyNode
}

/** A column that draws its children as react's renderNode does. */
@OpenUIComponent
@Composable
fun Col(children: List<AnyNode>) {
    Column { children.forEach { when (it) { is AnyNode.Any -> OpenUIRender(it.v) } } }
}

/** Text. */
@OpenUIName("Text")
@OpenUIComponent
@Composable
fun ColText(text: String) {
    BasicText("[text $text]")
}

/** A tag. */
@OpenUIComponent
@Composable
fun Tag(label: String) {
    BasicText("[tag $label]")
}

/**
 * react-lang, `Col(children: z.array(tagSchemaId(z.any(), "Node")))` whose renderer is
 * `renderNode(props.children)`, the same program (captured in jsdom): it draws
 * `[text a]b[tag c]` (the nested list in place, null as nothing) and onError gets `[]`; lang-core keeps
 * the list as written (`[Text, ["b", Tag], null]`) with no error.
 */
class NestedListTest {
    private val lib = OpenUILibrary(root = ColComponent, components = listOf(ColComponent, ColTextComponent, TagComponent))

    private fun available(): Boolean = runCatching { org.jetbrains.skiko.Library.load() }.isSuccess

    @Test
    fun theSignatureIsReacts() {
        assertEquals(listOf("Col", "Text", "Tag"), lib.componentNames)
        val spec = OpenUIValue.fromJson(lib.specJson) as com.openui.compose.OpenUIObject
        val col = ((spec["components"] as com.openui.compose.OpenUIObject)["Col"] as com.openui.compose.OpenUIObject)["signature"]
        assertEquals("Col(children: Node[])", col?.stringOrNull())
    }

    @Test
    fun aNestedListDrawsInPlaceAndNullDrawsNothingWithNoError() {
        if (!available()) return
        val errors = ArrayList<List<OpenUIError>>()
        val scene = ImageComposeScene(400, 800, Density(1f)) {
            OpenUIView("root = Col([Text(\"a\"), [\"b\", Tag(\"c\")], null])\n", false, lib, onError = { errors.add(it) })
        }
        try {
            scene.render(0)
            scene.render(16_000_000)
            val texts = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
            assertEquals("[text a]b[tag c]", texts.joinToString(""))
            assertEquals(listOf(emptyList()), errors)
        } finally {
            scene.close()
        }
    }
}
