package com.openui.fixture.namedtypes

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIFunction
import com.openui.compose.LocalOpenUIRenderObserver
import com.openui.compose.OpenUIChildren
import com.openui.compose.OpenUIError
import com.openui.compose.OpenUIInternalApi
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUINodeInfo
import com.openui.compose.OpenUIRender
import com.openui.compose.OpenUIRenderObserver
import com.openui.compose.OpenUIValue
import com.openui.compose.OpenUIView
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Throws. */
@OpenUIFunction
fun boom(x: Double): String = error("boom")

/** Lists its children's component names. */
@OpenUIComponent
@Composable
fun Kinds(children: OpenUIChildren) {
    BasicText("kinds " + children.joinToString { it.typeName ?: "text" })
}

/** Draws any value as react's renderNode does. */
@OpenUIComponent
@Composable
fun Show(value: OpenUIValue) {
    OpenUIRender(value)
}

/**
 * What typed components draw, against react-lang's Renderer for the same programs (captured with
 * react-lang; the expected text is react's, the library is named-types/reference.mjs).
 */
@OptIn(OpenUIInternalApi::class)
class ReactParityTest {
    private val lib = OpenUILibrary(root = BoxComponent, components = listOf(BoxComponent, OIUTextComponent, IconComponent, PopoverComponent, ShowComponent, KindsComponent),
        functions = listOf(BoomFunction))

    private fun available(): Boolean = runCatching { org.jetbrains.skiko.Library.load() }.isSuccess

    private class Drawn(val texts: List<String>, val errors: List<OpenUIError>, val rendered: List<String>, val mounted: Set<Pair<String, Long>>)

    private fun draw(program: String): Drawn {
        val errors = ArrayList<OpenUIError>()
        val rendered = ArrayList<String>()
        val mounted = HashSet<Pair<String, Long>>()
        val observer = object : OpenUIRenderObserver {
            override fun didRender(node: OpenUINodeInfo) { rendered.add(node.typeName) }
            override fun didMount(node: OpenUINodeInfo) { mounted.add(node.typeName to node.id) }
            override fun didUnmount(node: OpenUINodeInfo) {}
        }
        val scene = ImageComposeScene(400, 800, Density(1f)) {
            CompositionLocalProvider(LocalOpenUIRenderObserver provides observer) {
                OpenUIView(program, false, lib, onError = { errors.clear(); errors.addAll(it) })
            }
        }
        try {
            scene.render(0)
            scene.render(16_000_000)
            val texts = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
            return Drawn(texts, errors, rendered, mounted)
        } finally {
            scene.close()
        }
    }

    @Test
    fun aParentReadsItsChildrensTypeAndProps() {
        if (!available()) return
        // Popover tells children apart by `child.component(IconComponent)` and reads a child's props (`x.name`, Tabs-style).
        val d = draw("root = Popover([Icon(\"x\"), Text(\"y\"), \"note\"])")
        assertEquals("popover icon:x, text, other", d.texts.first())
        assertEquals(listOf("kinds Icon, Text, text"), draw("root = Kinds([Icon(\"x\"), Text(\"y\"), \"note\"])").texts)
    }

    @Test
    fun childrenOfAnyTypeDrawNestedArraysInPlaceAndNullAsNothing() {
        if (!available()) return
        // react: "[icon a]b[icon c]3true", no error.
        val d = draw("root = Popover([Icon(\"a\"), [\"b\", Icon(\"c\")], null, 3, true, {x: 1}])")
        assertEquals(listOf("icon a", "b", "icon c", "3", "true"), d.texts.drop(1))
        assertEquals(emptyList(), d.errors)
    }

    @Test
    fun aTypedListDropsANestedArrayAndNullAsReactDoes() {
        if (!available()) return
        // react: "[text a]", and a type-mismatch at /children/1.
        val d = draw("root = Box([Text(\"a\"), [Icon(\"b\"), Icon(\"c\")], null])")
        assertEquals(listOf("box   ", "text a "), d.texts)
        assertEquals(listOf("type-mismatch /children/1"), d.errors.map { "${it.code.wire} ${it.path}" })
    }

    @Test
    fun aStatementListedTwiceDrawsTwice() {
        if (!available()) return
        // react: "[icon x][icon x]" for both.
        assertEquals(listOf("icon x", "icon x"), draw("root = Popover(items)\nitems = [a, a]\na = Icon(\"x\")").texts.drop(1))
        assertEquals(listOf("icon x", "icon x"), draw("root = Box([i, i])\ni = Icon(\"x\")").texts.drop(1))
        // Each place is its own instance (react: one RenderNode per array index), also through OpenUIRender.
        val shown = draw("root = Show(items)\nitems = [a, a]\na = Icon(\"x\")")
        assertEquals(listOf("icon x", "icon x"), shown.texts)
        assertEquals(2, shown.mounted.count { it.first == "Icon" }, shown.mounted.toString())
    }

    @Test
    fun aComponentInsideAUnionCaseIsObserved() {
        if (!available()) return
        // react: "|[icon k]" (the trigger's children list).
        val d = draw("root = Box([], null, null, null, [Icon(\"k\")])")
        assertTrue("icon k" in d.texts, d.texts.toString())
        assertTrue("Icon" in d.rendered, d.rendered.toString())
    }

    @Test
    fun aNumberOrBooleanGivenToAStringPropIsItsText() {
        if (!available()) return
        // react: "[icon 42][icon 1.5][icon 1e+21][icon true]", no error (a `$variable` is not checked when parsed).
        val d = draw("\$a = 42\n\$b = 1.5\n\$c = 1e21\n\$d = true\nroot = Popover([Icon(\$a), Icon(\$b), Icon(\$c), Icon(\$d)])")
        assertEquals(listOf("icon 42", "icon 1.5", "icon 1e+21", "icon true"), d.texts.drop(1), "${d.texts} ${d.errors}")
        assertEquals(emptyList(), d.errors)
    }

    @Test
    fun aThrowingFunctionIsReportedAsLangCoreReportsIt() {
        if (!available()) return
        // lang-core: runtime-error "Evaluating prop "name" on Icon failed: @Boom threw: boom" (react-lang Renderer, same program).
        val d = draw("root = Popover([Icon(@Boom(1))])")
        assertEquals(listOf("runtime runtime-error Icon Evaluating prop \"name\" on Icon failed: @Boom threw: boom | Check the expression used for prop \"name\""),
            d.errors.map { "${it.source.wire} ${it.code.wire} ${it.component} ${it.message} | ${it.hint}" })
    }
}
