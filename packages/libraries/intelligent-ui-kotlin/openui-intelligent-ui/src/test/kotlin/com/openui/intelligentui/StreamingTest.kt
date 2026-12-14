package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIArray
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIValueContent
import androidx.compose.ui.semantics.SemanticsActions
import kotlin.test.Ignore
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

// Draws its children with a bare `OpenUIValueContent` call, as the runtime's README shows, without the
// library's guard (rememberOIUDraw): the runtime bug below shows through it.
@OpenUIName("RawProbe")
@OpenUIComponent
@Composable
internal fun OIURawProbe(children: List<OIUNode>, modifier: Modifier = Modifier) {
    Column(modifier) {
        BasicText("children: ${children.size}")
        if (children.size == 1) OpenUIValueContent(children[0].value) else OpenUIValueContent(OpenUIArray(children.map { it.value }))
    }
}

/**
 * Children drawn while a message streams in, and kept afterwards.
 *
 * The runtime's bug (kotlin-lang, `OpenUIValueContent` with a component's typed props):
 * `OpenUIValueContent(value)` finds the child view to draw by the identity of the component value
 * (`Node.descendant` looks the element up in an `IdentityHashMap` of the owner's subtree, rebuilt whenever
 * the owner is reconciled), while a typed component's props come from `OpenUIDecoder`'s cached
 * `derivedStateOf` read, which is recomputed only when the node's `contentState` or a direct child's
 * `contentState` changes. `NodeTree.node` deliberately does not assign an equal `NodeContent`, so when the
 * message is parsed again and a statement's values are made anew but equal (every chunk of a streamed
 * message re-creates the values of the statement being written), the node's `element` and its children
 * index move to the new values while the typed props keep the old, equal ones. The next time the
 * component's body runs (its parent re-runs it, a local or state it reads changes, a static
 * CompositionLocal above changes), `OpenUIValueContent(oldValue)` finds no view and draws nothing; the view
 * stays lost until the component's content changes. Reproduction: [theRuntimeFindsAChildByIdentity],
 * a child container's first child streamed 7 characters at a time. A fix in the runtime: resolve a
 * value to its node by position or by equality within the owner's slots (as `OpenUIChild` does with
 * its node), or recompute the typed read whenever the node is reconciled with a new element.
 *
 * The library guards against it (rememberOIUDraw in Nodes.kt): a render call runs again only for
 * other values, so a body that re-runs with its old values keeps the views it drew; its own
 * CompositionLocals, its text style included, are dynamic, so none forces a skipped render call to run;
 * and it draws plain string children itself, so it never changes the runtime's static
 * `LocalOpenUITextStyle`. What it cannot guard: content drawn for the first time after the props went
 * stale. A Popover's panel is drawn when it opens, so a Popover that streamed in opens with its
 * components missing ([aStreamedPopoverOpensWithItsComponents]); a message shown whole is not affected.
 */
@RunWith(RobolectricTestRunner::class)
class StreamingTest {
    private fun library(): OpenUILibrary = OpenUILibrary.IntelligentUI.extend(components = listOf(OIURawProbeComponent))

    /** [program] streamed [step] characters at a time, in light mode (so the theme can change after), then [block]; what it shows. */
    private fun streamed(program: String, step: Int, library: OpenUILibrary = OpenUILibrary.IntelligentUI, block: Screen.() -> Unit = {}): List<String> {
        return Screen(library = library).use {
            if (library === OpenUILibrary.IntelligentUI) it.dark = false
            it.stream(program, step)
            it.block()
            assertEquals(emptyList(), it.lastErrors.map { e -> e.message }, program)
            it.texts()
        }
    }

    @Ignore(
        "kotlin-lang runtime bug: OpenUIValueContent looks a child up by the identity of a value the typed props " +
            "may hold an older, equal copy of; the first child's Title is lost (see the class KDoc).",
    )
    @Test
    fun theRuntimeFindsAChildByIdentity() {
        val program = "root = RawProbe([RawProbe([Title(\"g1\")]), RawProbe([Title(\"g2\")])])\n"
        assertEquals(listOf("children: 2", "children: 1", "g1", "children: 1", "g2"), streamed(program, step = 7, library = library()))
    }

    @Test
    fun theLibrarysChildrenSurviveTheRuntimeBug() {
        val program = "root = NodeProbe([NodeProbe([Title(\"g1\")]), NodeProbe([Title(\"g2\")])])\n"
        for (step in listOf(1, 3, 7, 13)) {
            val texts = Screen(library = ProbeLibrary).use { it.stream(program, step); it.texts() }
            assertTrue(texts.containsAll(listOf("g1", "g2")), "step $step: $texts")
        }
    }

    /** Every container of the library, each holding containers, streamed in chunks of several sizes. */
    private val containers = mapOf(
        "Col" to "root = Col([Col([Title(\"a1\")]), Col([Title(\"a2\")])], 2, \"center\")",
        "Row" to "root = Col([Row([Row([Badge(\"a1\")]), Row([Badge(\"a2\")])], 2, null, \"between\", true)])",
        "Box" to "root = Col([Box([Box([Title(\"a1\")]), Box([Title(\"a2\")])], \"row\", 2, 3, \"#1d3557\", \"lg\", true)])",
        "Grid" to "root = Col([Grid([Card([Title(\"a1\")]), Card([Title(\"a2\")])], 2, 120, 3)])",
        "Card" to "root = Col([Card([Row([Title(\"a1\")]), Col([Text(\"a2\")])], \"soft\", 2, 4)])",
        "Carousel" to "root = Col([Carousel([Card([Title(\"a1\")]), Card([Title(\"a2\")])], 160, 3)])",
        "Pressable" to "root = Col([Pressable([Row([Title(\"a1\")]), Col([Title(\"a2\")])], @ToAssistant(\"go\"), true, 3, \"info\", \"lg\")])",
        "Form" to "root = Col([Form([Row([Title(\"a1\")]), Col([Title(\"a2\")])])])",
        "List" to "root = Col([List([ListItem(\"a1\", \"one\", \"1\", [Row([Badge(\"b1\")]), Col([Text(\"b2\")])]), \"a2\"], \"number\", true)])",
        "ListItem" to "root = Col([ListItem(\"a1\", \"one\", null, [Row([Badge(\"b1\")]), Col([Text(\"b2\")])])])",
        "Text" to "root = Col([Text([Badge(\"a1\"), \" and \", Badge(\"a2\")], \"sm\", \"muted\", \"medium\")])",
        "Table" to "root = Col([Table([\"Name\", \"State\"], [[\"x\", Row([Badge(\"a1\")])], [\"y\", Col([Badge(\"a2\")])]])])",
        "Popover" to "root = Col([Popover([Row([Badge(\"a1\")])], [Col([Title(\"a2\")])])])",
        "Flashcard" to "root = Col([Flashcard([Row([Title(\"a1\")])], [Col([Title(\"a2\")])], \"Tap\")])",
    )

    @Test
    fun everyContainerDrawsItsStreamedChildren() {
        for ((name, program) in containers) {
            val whole = streamed(program, step = program.length)
            assertTrue(whole.any { "a1" in it }, "$name shown whole: $whole")
            for (step in listOf(1, 3, 7, 13)) {
                assertEquals(whole, streamed(program, step), "$name streamed $step at a time")
            }
        }
    }

    @Test
    fun aPopoverShownWholeOpensWithItsComponents() = screen {
        show(containers.getValue("Popover"))
        click("a1")
        assertTrue(texts().containsAll(listOf("a1", "a2")), texts().toString())
    }

    @Ignore(
        "kotlin-lang runtime bug (see the class KDoc): the panel's content is first drawn when it opens, after " +
            "the message streamed in, from typed props that hold older, equal values: its components are not found.",
    )
    @Test
    fun aStreamedPopoverOpensWithItsComponents() {
        val texts = streamed(containers.getValue("Popover"), step = 7) { click("a1") }
        assertTrue(texts.containsAll(listOf("a1", "a2")), texts.toString())
    }

    @Test
    fun streamedChildrenStayWhenTheThemeChangesAndACardFlips() {
        val flashcard = containers.getValue("Flashcard")
        val flipped = streamed(flashcard, step = 7) {
            dark = true
            frames()
            click(label(nodes(true).first { "a1" in label(it) && it.config.contains(SemanticsActions.OnClick) }))
            frames(35)
        }
        assertTrue(flipped.any { "a2" in it }, flipped.toString())
        for ((name, program) in containers) {
            val after = streamed(program, step = 7) { dark = true; frames() }
            assertTrue(after.any { "a1" in it }, "$name after the theme changed: $after")
        }
    }
}
