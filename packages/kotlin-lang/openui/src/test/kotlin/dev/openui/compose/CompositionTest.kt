package dev.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Runtime behaviour that needs a composition (desktop JVM, ImageComposeScene; skipped where the
 * desktop renderer cannot load): "no box", a Compose dialog, layout inspection, links while
 * streaming.
 */
class CompositionTest {
    private fun available(): Boolean = skiaAvailable

    private class Observer : OpenUIRenderObserver {
        val renders = HashMap<String, Int>()
        val mounts = ArrayList<OpenUINodeInfo>()
        val unmounts = ArrayList<OpenUINodeInfo>()
        override fun didRender(node: OpenUINodeInfo) { renders[node.typeName] = (renders[node.typeName] ?: 0) + 1 }
        override fun didMount(node: OpenUINodeInfo) { mounts.add(node) }
        override fun didUnmount(node: OpenUINodeInfo) { unmounts.add(node) }
    }

    private class Scene(lib: OpenUILibrary, val wrap: @Composable (@Composable () -> Unit) -> Unit = { it() }) : AutoCloseable {
        val actions = ArrayList<OpenUIActionEvent>()
        var errors: List<OpenUIError> = emptyList()
        var errorCalls = 0
        val observer = Observer()
        var heightPx = 0
        /** What the view asked the app to open: a fake LocalUriHandler, so tests never reach the real browser. */
        val opened = ArrayList<String>()
        private val uriHandler = object : UriHandler { override fun openUri(uri: String) { opened.add(uri) } }
        val session = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined, onAction = { actions.add(it) }, onError = { errors = it; errorCalls++ })
        val scene = ImageComposeScene(780, 4000, Density(2f)) {
            CompositionLocalProvider(LocalOpenUIRenderObserver provides observer, LocalUriHandler provides uriHandler) {
                Box(Modifier.width(390.dp).onSizeChanged { heightPx = it.height }) { wrap { OpenUIView(session) } }
            }
        }
        private var t = 0L
        fun frames(n: Int = 3) = repeat(n) { t += 16_000_000; scene.render(t) }
        fun show(program: String, finish: Boolean = true) { session.append(program); if (finish) session.finish(); frames() }
        fun nodes(): List<SemanticsNode> = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
        fun texts(): List<String> = nodes().flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
        fun described(d: String): SemanticsNode? = nodes().firstOrNull { n -> n.config.getOrNull(SemanticsProperties.ContentDescription)?.contains(d) == true }
        fun click(label: String) {
            val n = nodes().first { n -> n.config.getOrNull(SemanticsActions.OnClick) != null &&
                (n.config.getOrNull(SemanticsProperties.ContentDescription)?.contains(label) == true || n.config.getOrNull(OpenUISemantics.PressLabel) == label) }
            n.config.getOrNull(SemanticsActions.OnClick)!!.action!!.invoke()
            frames()
        }
        override fun close() = scene.close()
    }

    // ---- a component that draws nothing ----

    private val nothing = testComponent("Nothing", props = listOf(OpenUIProp.bool("open"))) { ctx ->
        if (ctx.bool("open") == true) BasicText("open") else ctx.drawsNothing()
    }

    @Test
    fun aComponentThatDrawsNothingTakesNoGap() {
        if (!available()) return
        val lib = OpenUILibrary(basicComponents + nothing, "Stack")
        fun height(program: String): Pair<Int, Scene> {
            val s = Scene(lib)
            s.show(program)
            return s.heightPx to s
        }
        val (two, a) = height("root = Stack([TextContent(\"x\"), TextContent(\"y\")])")
        val (withNothing, b) = height("root = Stack([TextContent(\"x\"), Nothing(false), TextContent(\"y\")])")
        assertEquals(two, withNothing, "no box, no gap")
        val info = (b.session.rootInfo!!.slots[0].second[1] as OpenUIEntry.Child).info
        assertTrue(info.drawsNothing)
        val (withOpen, c) = height("root = Stack([TextContent(\"x\"), Nothing(true), TextContent(\"y\")])")
        assertTrue(withOpen > two)
        assertFalse((c.session.rootInfo!!.slots[0].second[1] as OpenUIEntry.Child).info.drawsNothing)
        listOf(a, b, c).forEach { it.close() }
    }

    // ---- a model as the root ----

    @Test
    fun aModelAsTheRootIsAcceptedAndDrawsNothingAsReactLangDoes() {
        if (!available()) return
        // react-lang: createLibrary({root: "Part", components: [Part, ...]}) with Part's renderer returning
        // null is accepted (it checks only that the root is a component); `root = Part("x")` draws nothing,
        // and onError gets [].
        val part = testModel("Part", props = listOf(OpenUIProp.string("v")))
        val lib = OpenUILibrary(listOf(part) + basicComponents, "Part")
        assertEquals("Part", lib.root)
        Scene(lib).use { s ->
            s.show("root = Part(\"x\")")
            assertEquals(emptyList(), s.texts())
            assertEquals(0, s.heightPx)
            assertEquals(1, s.errorCalls)
            assertEquals(emptyList(), s.errors)
        }
    }

    // ---- a Compose dialog ----

    private val modalish = testComponent("Modalish", props = listOf(OpenUIProp.string("title"), OpenUIProp.bool("open", bindable = true), OpenUIProp.children("children"))) { ctx ->
        val open = ctx.binding<Boolean?>("open", null, { it.boolOrNull() }, { if (it == null) OpenUIValue.NULL else OpenUIValue.of(it) })
        if (open.value != true) { ctx.drawsNothing(); return@testComponent }
        Dialog(onDismissRequest = { open.value = false }) {
            Box(Modifier.semantics { contentDescription = "dialog ${ctx.string("title")}" }) { ctx.Children("children") }
        }
    }
    private val program = """
        ${'$'}open = false
        root = Stack([TextContent("page"), Button("Show", @Set(${'$'}open, true)), Modalish("Hi", ${'$'}open, [TextContent("inside"), Button("Close", @Set(${'$'}open, false))])])
    """.trimIndent()

    @Test
    fun aComposeDialogIsInTheSemanticsTreeAndItsChildrenAreObserved() {
        if (!available()) return
        Scene(OpenUILibrary(basicComponents + modalish, "Stack")).use { s ->
            s.show(program)
            val closedHeight = s.heightPx
            assertFalse("inside" in s.texts())
            s.click("Show")
            s.frames()
            assertNotNull(s.described("dialog Hi"), "the dialog is in the scene's semantics")
            assertTrue("inside" in s.texts())
            assertEquals(closedHeight, s.heightPx, "the dialog draws over the message")
            assertTrue(s.observer.mounts.any { it.typeName == "TextContent" && it.props.any { p -> p.second.stringOrNull() == "inside" } }, "children are observed")
            s.click("Close")
            s.frames()
            assertFalse("inside" in s.texts())
            assertTrue(s.observer.unmounts.any { it.typeName == "TextContent" })
        }
    }

    // ---- layout inspection ----

    @Test
    fun layoutInspectionMarksEveryComponentAndWhereItPlacedItsChildren() {
        if (!available()) return
        Scene(basicLibrary(), wrap = { CompositionLocalProvider(LocalOpenUILayoutInspection provides true) { it() } }).use { s ->
            s.show("root = Stack([TextContent(\"a\"), TextContent(\"b\")], \"row\")")
            val root = s.session.rootInfo!!
            val marked = s.nodes().filter { it.config.getOrNull(OpenUISemantics.LayoutNode) != null }
            assertEquals(3, marked.size, "the Stack and its two children")
            val stack = marked.first { it.config[OpenUISemantics.LayoutNode] == root.id }
            val boxes = stack.config[OpenUISemantics.LayoutItems].boxes
            assertEquals(2, boxes.size)
            assertTrue(boxes[1].left >= boxes[0].right, "a row: the second child right of the first")
        }
        Scene(basicLibrary()).use { s ->
            s.show("root = Stack([TextContent(\"a\")])")
            assertTrue(s.nodes().none { it.config.getOrNull(OpenUISemantics.LayoutNode) != null }, "off by default")
        }
    }

    // ---- OpenUIRender ----

    private val show = testComponent("Show", props = listOf(OpenUIProp.any("value"))) { ctx ->
        OpenUIComponentBody(ctx) { OpenUIRender(ctx.value("value")) }
    }
    private val pick = testComponent("Pick", props = listOf(OpenUIProp.any("value"))) { ctx ->
        // A component nested in an object inside the list: value[0].s
        OpenUIComponentBody(ctx) { OpenUIRender(((ctx.value("value") as? OpenUIArray)?.get(0) as? OpenUIObject)?.get("s") ?: OpenUIValue.NULL) }
    }

    @Test
    fun openUIRenderDrawsAValueAsRenderNodeIncludingAComponentInAnObjectInAList() {
        if (!available()) return
        Scene(OpenUILibrary(basicComponents + show + pick, "Stack")).use { s ->
            s.show("root = Stack([Show([{s: TextContent(\"hidden\")}, \"text\", 3, TextContent(\"direct\"), null]), Pick([{s: TextContent(\"picked\")}, \"x\"])])")
            val texts = s.texts()
            assertTrue("direct" in texts && "text" in texts && "3" in texts, texts.toString())
            assertTrue("picked" in texts, "a component nested in an object in a list draws: $texts")
            assertFalse("hidden" in texts, "an object draws nothing")
            assertFalse("x" in texts, "Pick draws only value[0].s")
            assertTrue(s.observer.mounts.any { it.typeName == "TextContent" && it.props.any { p -> p.second.stringOrNull() == "picked" } }, "drawn as a child node")
            // A tool result shaped like a component stays data.
            s.show("root = Pick([{s: {type: \"element\", typeName: \"TextContent\", props: {text: \"fake\"}}}])")
            assertFalse("fake" in s.texts())
        }
    }
}
