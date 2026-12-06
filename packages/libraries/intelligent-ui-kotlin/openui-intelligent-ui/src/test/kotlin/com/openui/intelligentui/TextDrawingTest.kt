package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.ClipboardManager
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.Density
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIView
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The Text group drawn in a real OpenUIView: what it shows, its semantics, its links and its copy button. */
@RunWith(RobolectricTestRunner::class)
class TextDrawingTest {
    /** The examples of the Text group. */
    @Test
    fun everyExampleOfTheTextGroupDrawsWithoutErrors() {
        val mine = listOf("Title-1", "Text-1", "Text-2", "Caption-1", "Label-1", "Badge-1", "Link-1", "List-1", "List-2", "ListItem-1", "Quote-1", "Code-1", "Math-1")
        for (name in mine) screen {
            show(Render.example(name))
            assertEquals(emptyList(), lastErrors.map { it.message }, name)
            assertTrue(texts().isNotEmpty(), name)
        }
    }

    @Test
    fun titleIsAHeadingAndCaptionAndLabelShowTheirText() = screen {
        show("root = Col([Title(\"Readers\", \"lg\"), Caption(\"Last week\"), Label(\"Address\")])\n")
        val title = withText("Readers").single()
        assertTrue(title.config.contains(SemanticsProperties.Heading))
        assertTrue(texts().containsAll(listOf("Last week", "Address")), texts().toString())
    }

    @Test
    fun aListOfStringsIsOneParagraph() = screen {
        show("root = Col([Text([\"One, \", \"two, \", 3])])\n")
        assertTrue(texts().contains("One, two, 3"), texts().toString())
    }

    @Test
    fun componentsFlowInTheLineWithTheWords() = screen {
        show("root = Col([Text([\"Level \", Badge(\"Easy\", \"success\"), \" and \", Math(\"x^2\", true), \" done.\"], \"sm\")])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        val t = texts()
        assertTrue(t.contains("Level  and  done."), t.toString())
        assertTrue(t.contains("Easy") && t.contains("x^2"), t.toString())
        // The badge sits on the words' line, after "Level ": to the right of the paragraph's start, not below it.
        val words = withText("Level").single()
        val badge = withText("Easy").single()
        assertTrue(badge.boundsInRoot.left > words.boundsInRoot.left, "${badge.boundsInRoot} in ${words.boundsInRoot}")
        assertTrue(badge.boundsInRoot.top < words.boundsInRoot.bottom && badge.boundsInRoot.bottom > words.boundsInRoot.top)
    }

    @Test
    fun maxLinesClampsALongParagraph() = screen {
        val long = "Hills, tiled facades and the Tagus. ".repeat(20)
        show("root = Col([Text(\"$long\", \"sm\"), Text(\"$long\", \"sm\", null, null, false, false, false, 2)])\n")
        val (full, cut) = withText("Hills").sortedBy { it.boundsInRoot.top }
        val line = 14 * 1.55f * 2   // sm: 14sp at 1.55, at density 2
        assertTrue(full.size.height > line * 3, "${full.size}")
        // Android rounds each line up to a whole pixel.
        assertTrue(cut.size.height <= line * 2 + 2, "${cut.size}")
    }

    // A device with no browser: the platform throws for a URL nothing opens. The press does nothing.
    @Test
    fun aLinkNothingCanOpenDoesNotThrow() = screen {
        links.nothingOpens = true
        show("root = Col([Link(\"Read more\", \"https://example.com/story\")])\n")
        click("Read more")
        assertEquals(listOf("https://example.com/story"), links.opened)
        assertEquals(emptyList(), lastErrors.map { it.message })
    }

    @Test
    fun aLinkOpensItsWebUrlThroughTheUriHandler() = screen {
        show("root = Col([Link(\"Read more\", \" https://example.com/story \"), Link(\"\", \"https://Example.org/a\"), Link(\"Not a link\", \"javascript:alert(1)\")])\n")
        click("Read more")
        assertEquals(listOf("https://example.com/story"), links.opened)
        // No label: the host names it.
        click("example.org")
        assertEquals("https://Example.org/a", links.opened.last())
        // Anything but http(s) is plain text: nothing to press.
        val plain = nodes(true).first { text(it) == "Not a link" }
        assertFalse(plain.config.contains(SemanticsActions.OnClick))
    }

    @Test
    fun aListHidesItsNumbersAndDotsButShowsCustomMarkers() = screen {
        show(Render.example("List-2"))
        assertTrue(texts().containsAll(listOf("8:00", "Breakfast at the market", "Fresh bread and coffee", "Grilled sardines by the river.")), texts().toString())
        show("root = Col([List([\"Preheat\", \"Mix\"], \"number\"), List([ListItem(\"Step\", null, \"A\")])])\n")
        val t = texts()
        assertFalse(t.contains("1") || t.contains("2"), t.toString())
        assertTrue(t.containsAll(listOf("Preheat", "Mix", "A", "Step")), t.toString())
    }

    @Test
    fun aListItemOnItsOwnShowsItsContent() = screen {
        show("root = Col([ListItem(\"Pack\", \"Shoes by the door\", \"☔\", [Badge(\"Nuts\"), Badge(\"Fruit\")])])\n")
        val t = texts()
        assertTrue(t.containsAll(listOf("Pack", "Shoes by the door", "Nuts", "Fruit")), t.toString())
        assertFalse(t.contains("☔"), t.toString())
        // Inline children share a line.
        val (a, b) = listOf("Nuts", "Fruit").map { withText(it).single().boundsInRoot }
        assertEquals(a.top, b.top, 1f)
        assertTrue(b.left > a.right)
    }

    @Test
    fun aQuoteShowsItsCite() = screen {
        show(Render.example("Quote-1"))
        assertTrue(texts().contains("Proverb"), texts().toString())
    }

    @Test
    fun mathDrawsItsTexSource() = screen {
        show(Render.example("Math-1"))
        val t = texts()
        assertTrue(t.contains("E = mc^2") && t.contains("\\frac{a + b}{2} \\geq \\sqrt{ab}"), t.toString())
    }

    @Test
    fun codeCopiesItsSourceAndSaysSoForAMoment() {
        val clipboard = object : ClipboardManager {
            var copied: AnnotatedString? = null
            override fun setText(annotatedString: AnnotatedString) { copied = annotatedString }
            override fun getText(): AnnotatedString? = copied
        }
        val source = "def area(r):\n\treturn r * r\n"
        val program = "root = Col([Code(\"${source.replace("\n", "\\n").replace("\t", "\\t")}\", \"python\")])\n"
        val scene = RenderScene(780, 1200, Density(2f)) {
            @Suppress("DEPRECATION")
            CompositionLocalProvider(LocalClipboardManager provides clipboard) {
                OpenUIView(program, false, OpenUILibrary.IntelligentUI)
            }
        }
        try {
            var time = 0L
            fun frames() = repeat(3) { time += 16_000_000; scene.render(time) }
            fun nodes() = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = true) }
            fun described(label: String) = nodes().firstOrNull { it.config.getOrNull(SemanticsProperties.ContentDescription)?.contains(label) == true }
            frames()
            val texts = nodes().mapNotNull { it.config.getOrNull(SemanticsProperties.Text)?.joinToString { s -> s.text } }
            assertTrue(texts.any { it == "python" }, texts.toString())
            // The source as a <pre> shows it: the tab at an eight-column stop, no empty last row.
            assertTrue(texts.any { it == "def area(r):\n        return r * r" }, texts.toString())
            val copy = described("Copy code") ?: error("no copy button")
            copy.config[SemanticsActions.OnClick].action?.invoke()
            frames()
            // The clipboard gets the source's own text, tabs and final newline included.
            assertEquals(source, clipboard.copied?.text)
            assertTrue(described("Copied") != null)
            assertNull(described("Copy code"))
            // The scene's clock moves with its frames.
            time += (COPY_FEEDBACK_MILLIS + 300) * 1_000_000L
            scene.render(time)
            frames()
            assertTrue(described("Copy code") != null)
        } finally {
            scene.close()
        }
    }
}
