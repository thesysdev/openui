package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUILibrary
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// ---- Test-only components (listed only in LayoutLibrary) ----

// A block of known size: its label is how the tests find it.
@OpenUIName("Block")
@OpenUIComponent
@Composable
internal fun OIUBlockProbe(label: String, modifier: Modifier = Modifier, width: Double? = null, height: Double? = null) {
    val sized = if (width != null) modifier.width(width.dp) else modifier
    BasicText(label, sized.height((height ?: 20.0).dp))
}

// Shows the ink of the theme where it is drawn.
@OpenUIName("Ink")
@OpenUIComponent
@Composable
internal fun OIUInkProbe(modifier: Modifier = Modifier) {
    BasicText("ink=" + Integer.toHexString(IntelligentUITheme.colors.ink.value.shr(32).toInt()), modifier)
}

internal val LayoutLibrary: OpenUILibrary by lazy {
    OpenUILibrary.IntelligentUI.extend(components = listOf(OIUBlockProbeComponent, OIUInkProbeComponent))
}

private inline fun <T> layoutScreen(width: Int = 390, block: Screen.() -> T): T {
    return Screen(width = width, library = LayoutLibrary).use { it.block() }
}

/** Where the view showing [label] is, in dp. */
private fun Screen.at(label: String): Rect {
    val n = nodes().firstOrNull { text(it) == label } ?: error("no '$label' in ${texts()}")
    val d = 2f // Screen's density
    // Unclipped: an item scrolled out of a carousel keeps its place.
    // On the screen: a popup is a window of its own.
    val p = n.positionOnScreen
    return Rect(p.x / d, p.y / d, (p.x + n.size.width) / d, (p.y + n.size.height) / d)
}

/** Presses and releases [key], as a keyboard would (the scene takes key events only, so one is made here). */
private fun Screen.press(key: Key) {
    for (down in listOf(true, false)) scene.sendKeyEvent(key, down)
    frames()
}

private fun near(expected: Float, actual: Float, message: String = "") =
    assertTrue(abs(expected - actual) <= 1f, "expected $expected, got $actual $message")

/** The layout components: flex, flow spacing, Box, Card, Grid, Carousel, Popover, and upstream's examples. */
@RunWith(RobolectricTestRunner::class)
class LayoutTest {
    // ---- Col and flow spacing ----

    @Test
    fun aColumnWithoutGapSpacesBlocksLikeAnArticle() = layoutScreen {
        show("root = Col([Block(\"a\"), Block(\"b\"), Col([Block(\"c\"), Block(\"d\")]), Title(\"T\"), Block(\"e\")])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        near(0f, at("a").top)
        near(44f, at("b").top, "(section, 24)")
        near(88f, at("c").top)
        near(120f, at("d").top, "(nested column, group 12)")
        near(164f, at("T").top)
        near(at("T").bottom + 12f, at("e").top, "(after a title, group 12)")
    }

    @Test
    fun anExplicitGapWinsAndAlignmentPlacesChildren() = layoutScreen {
        show("root = Col([Col([Block(\"a\", 50), Block(\"b\", 50)], 2, \"end\"), Col([Block(\"c\", 50)], 0, \"center\")])\n")
        near(28f, at("b").top - at("a").top)
        near(390f, at("a").right)
        near(170f, at("c").left)
    }

    // ---- Row ----

    @Test
    fun rowsGrowSpacersGapAlignAndJustify() = layoutScreen {
        show(
            "root = Col([" +
                "Row([Block(\"a\", 50), Spacer(), Block(\"b\", 50)]), " +
                "Row([Block(\"c\", 50), Block(\"d\", 50)]), " +
                "Row([Block(\"e\", 50, 20), Block(\"f\", 50, 40)]), " +
                "Row([Block(\"g\", 50), Block(\"h\", 50)], 0, null, \"end\"), " +
                "Row([Block(\"i\", 50), Block(\"j\", 50), Block(\"k\", 50)], null, null, \"between\")" +
                "], 2)\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        near(390f, at("b").right, "(the Spacer fills the row)")
        near(at("c").right + 8f, at("d").left, "(a row's gap is 8 by default)")
        near(at("f").top + 10f, at("e").top, "(items are vertically centered)")
        near(390f, at("h").right)
        near(at("g").right, at("h").left)
        near(170f, at("j").left)
        near(390f, at("k").right)
    }

    @Test
    fun aWrappingRowBreaksLinesAndARowShrinksItsText() = layoutScreen {
        show("root = Col([Row([Block(\"w1\", 300), Block(\"w2\", 300)], 2, null, null, true), Row([Block(\"badge-like\", 100), Title(\"A long title that will have to wrap inside the row\")])], 4)\n")
        near(0f, at("w2").left)
        near(at("w1").bottom + 8f, at("w2").top)
        assertTrue(at("A long title that will have to wrap inside the row").right <= 390.5f)
    }

    // A row whose buttons leave its text almost no room wraps, so the text is never a column of letters.
    @Test
    fun aCrowdedRowWrapsInsteadOfSqueezingItsText() = layoutScreen {
        show(
            "root = Col([" +
                "Row([Button(\"Submit request\", null, null, null, null, null, null, true), Caption(\"We reply within a day\")]), " +
                "Row([Button(\"Choose the MacBook Air\"), Button(\"Choose the Dell XPS 13\"), Button(\"Choose the ThinkPad X1\")])" +
                "], 4)\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        val note = at("We reply within a day")
        assertTrue(note.top >= at("Submit request").bottom, "the caption moves under the button: $note")
        assertTrue(note.height < 30f, "the caption is one line: $note")
        val third = at("Choose the ThinkPad X1")
        assertTrue(third.top >= at("Choose the MacBook Air").bottom, "the third button starts a new line: $third")
        assertTrue(third.height < 30f, "its label is one line: $third")
    }

    // A full-width Button leaves an Image after it less than no room: the row wraps, it does not throw.
    @Test
    fun aPhotoAfterAnItemThatFillsTheRowMovesToItsOwnLine() = layoutScreen {
        show(
            "root = Col([" +
                "Row([Button(\"Buy now\", null, null, null, null, null, null, true), Image(\"https://example.com/a.jpg\", \"Photo\")]), " +
                "Row([Button(\"A long button label that takes the row\"), Button(\"Another long button label\"), Image(\"https://example.com/b.jpg\", \"Second\")])" +
                "], 4)\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue(at("Buy now").height > 0f)
    }

    @Test
    fun threePhotosShareOneLine() = layoutScreen {
        show(
            "root = Col([Row([Image(\"https://example.com/a.jpg\", \"One\"), Image(\"https://example.com/b.jpg\", \"Two\"), Image(\"https://example.com/c.jpg\", \"Three\")])], 4)\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        val photos = listOf("One", "Two", "Three").map { name -> nodes().first { description(it) == name } }
        assertEquals(1, photos.map { it.positionInRoot.y }.distinct().size, photos.map { it.positionInRoot }.toString())
        assertTrue(photos[2].size.width in 1..photos[0].size.width)
    }

    // ---- Box ----

    @Test
    fun aBoxPadsInsideItsBorderGrowsWithFlexAndKeepsAPxWidth() = layoutScreen {
        show(
            "root = Col([" +
                "Box([Block(\"p\")], null, null, 2, null, null, true), " +
                "Row([Box([Block(\"l\")], null, null, null, null, null, null, null, null, 1), Box([Block(\"r\")], null, null, null, null, null, null, null, null, 1)]), " +
                "Row([Box([Block(\"fixed\")], null, null, null, null, null, null, 200), Block(\"long\", 400)])" +
                "], 2)\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        near(9f, at("p").left, "(padding 8 inside a 1dp border)")
        near(199f, at("r").left, "(two flex 1 boxes share the row)")
        near(208f, at("long").left, "(a px width is not squeezed)")
    }

    @Test
    fun aRawBackgroundGivesItsContentAReadableInk() = layoutScreen {
        show("root = Col([Box([Ink()], null, null, null, \"#1d3557\"), Box([Ink()], null, null, null, \"#fef3c7\"), Box([Ink()], null, null, null, \"info\")])\n")
        val inks = texts().filter { it.startsWith("ink=") }
        assertEquals("ink=ffffffff", inks[0])
        assertEquals("ink=ff0d0d0d", inks[1])
        // A token background follows the theme.
        assertTrue(inks[2] in listOf(false, true).map { "ink=" + Integer.toHexString(IntelligentTheme.of(it).colors.ink.value.shr(32).toInt()) }, inks.toString())
    }

    // ---- Card ----

    @Test
    fun aCardPadsItsBlocksAndSpacesThemAtTheGroupSize() = layoutScreen {
        show("root = Col([Card([Block(\"a\"), Block(\"b\")]), Card([Block(\"c\")], \"soft\", 1, 2)])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        // A narrow window (390 wide): 16dp padding inside the 1dp border.
        near(17f, at("a").left)
        near(17f, at("a").top)
        near(at("a").bottom + 12f, at("b").top)
        near(9f, at("c").left, "(explicit padding 2)")
    }

    @Test
    fun aDividerIsOneDpBetweenBlocks() = layoutScreen {
        show("root = Col([Block(\"a\"), Divider(), Block(\"b\")], 2)\n")
        near(at("a").bottom + 17f, at("b").top)
    }

    // ---- Grid ----

    @Test
    fun aGridPlacesCellsInEqualTracksAndDropsColumnsWhenNarrow() = layoutScreen {
        val cells = (1..5).joinToString(", ") { "Block(\"g$it\")" }
        show("root = Col([Grid([$cells], 3)])\n")
        near(134f, at("g2").left)
        near(268f, at("g3").left)
        near(0f, at("g4").left)
        near(32f, at("g4").top)
        show("root = Col([Grid([$cells], 3, 180)])\n")
        near(201f, at("g2").left, "(180 wide cells: two columns fit in 390)")
        near(0f, at("g3").left)
    }

    // ---- Carousel ----

    @Test
    fun aCarouselPlacesItemsAtItsWidthAndScrollsWithItsArrows() = layoutScreen {
        val items = (1..5).joinToString(", ") { "Block(\"c$it\")" }
        show("root = Col([Carousel([$items], 220)])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        near(232f, at("c2").left)
        near(220f, at("c1").width)
        assertTrue(nodes().any { prop(it, SemanticsProperties.Role) == Role.Carousel })
        assertFalse(nodes(true).any { label(it) == "Previous" })
        click("Next")
        frames(60)
        near(-232f, at("c1").left, "(Next scrolls one item)")
        click("Previous")
        frames(60)
        near(0f, at("c1").left)
    }

    @Test
    fun aCarouselOnATouchScreenHasNoArrows() = Screen(touch = true).use {
        val items = (1..5).joinToString(", ") { n -> "Block(\"c$n\")" }
        it.show("root = Col([Carousel([$items], 220)])\n")
        assertFalse(it.nodes(true).any { n -> it.label(n) == "Next" || it.label(n) == "Previous" })
    }

    @Test
    fun aCarouselItemIsAtMost85PercentOfTheTrack() = layoutScreen {
        show("root = Col([Carousel([Block(\"x1\"), Block(\"x2\")], 640, 0)])\n")
        near(331.5f, at("x2").left)
    }

    // ---- Popover ----

    @Test
    fun aPopoverOpensOnPressAndClosesOnEscapeTabAndAPressOutside() = layoutScreen {
        show("root = Col([Popover(\"CPI\", \"Consumer Price Index\"), Block(\"below\")])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        val trigger = nodes(true).first { text(it) == "CPI" }
        assertEquals(Role.Button, prop(trigger, SemanticsProperties.Role))
        assertTrue(trigger.config.contains(SemanticsActions.Expand))
        assertFalse(texts().contains("Consumer Price Index"))

        click("CPI")
        assertTrue(texts().contains("Consumer Price Index"), texts().toString())
        assertTrue(nodes().any { prop(it, SemanticsProperties.PaneTitle) == "CPI" })
        // Below its trigger, 8dp down.
        near(at("CPI").bottom + 8f + 12f, at("Consumer Price Index").top, "(gap 8, then padding 12 and the border)")
        press(Key.Escape)
        assertFalse(texts().contains("Consumer Price Index"), "Escape closes")
        assertEquals(true, prop(nodes(true).first { text(it) == "CPI" }, SemanticsProperties.Focused), "focus is back on the trigger")

        click("CPI")
        press(Key.Tab)
        assertFalse(texts().contains("Consumer Price Index"), "Tab past the panel's last control closes")

        click("CPI")
        tap(Offset(300f, 1500f))
        assertFalse(texts().contains("Consumer Price Index"), "a press outside closes")
    }

    @Test
    fun anIconOnlyTriggerIsNamedShowDetailsAndNodesShowInThePanel() = layoutScreen {
        show("root = Col([Popover([Spacer()], [Title(\"Consumer Price Index\", \"sm\"), Block(\"detail\")])])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        click("Show details")
        near(at("Consumer Price Index").bottom + 8f, at("detail").top, "(the panel's gap is 8)")
    }

    @Test
    fun streamedLayoutsDrawWithoutErrors() = layoutScreen {
        stream(
            "root = Col([Title(\"Plan\", \"lg\"), Card([Title(\"Day 1\"), Row([Block(\"a\", 40), Spacer(), Block(\"b\", 40)])]), " +
                "Grid([Card([Block(\"g1\")]), Card([Block(\"g2\")])], 2), Carousel([Box([Block(\"c1\")], null, null, 2, \"surface\", \"lg\")], 200), " +
                "Popover(\"More\", \"Details\")])\n",
            step = 7,
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        assertTrue(texts().containsAll(listOf("Plan", "Day 1", "a", "b", "g1", "g2", "c1", "More")), texts().toString())
    }

    @Test
    fun aStatementListedTwiceDrawsTwice() = layoutScreen {
        show("a = Block(\"twice\")\nroot = Col([Row([a, a]), Col([a, a])])\n")
        assertEquals(4, texts().count { it == "twice" })
    }

    // ---- Upstream's examples ----

    @Test
    fun everyLayoutExampleDraws() {
        // Popover-1's icon trigger is a lone component, which a slot does not take here (as in the Swift
        // port); GalleryTest pins that error.
        for (name in listOf("Col-1", "Row-1", "Box-1", "Grid-1", "Card-1", "Carousel-1", "Popover-1", "Divider-1", "Spacer-1")) layoutScreen {
            show(Render.example(name))
            val unexpected = lastErrors.filter { it.severity == null }
                .filterNot { name == "Popover-1" && it.component == "Popover" }
            assertEquals(emptyList(), unexpected.map { "${it.code.wire}: ${it.message}" }, name)
        }
    }

    // ---- The rules, without drawing ----

    @Test
    fun flowMarginsFollowUpstreamsTiers() {
        val s = IntelligentSpacing()
        assertEquals(0.dp, flowMargin(null, "Text", false, false, false, s))
        assertEquals(24.dp, flowMargin("Card", "Text", false, false, false, s))
        assertEquals(12.dp, flowMargin("Card", "Text", false, true, false, s))
        assertEquals(12.dp, flowMargin("Card", "Text", false, false, true, s))
        assertEquals(12.dp, flowMargin("Title", "Card", false, false, false, s))
        assertEquals(8.dp, flowMargin("Title", "Text", false, false, false, s))
        assertEquals(8.dp, flowMargin("Title", "Caption", false, true, true, s))
        assertEquals(8.dp, flowMargin("Title", "Row", true, false, false, s))
        assertEquals(4.dp, flowMargin("Caption", "Title", false, false, false, s))
        assertEquals(12.dp, flowMargin("Text", "Text", false, false, false, s))
    }

    @Test
    fun cardSizedTypeFollowsUpstreamsSelectors() {
        assertEquals(OIUCardText.Opener, cardText("Title", "md", direct = true, opener = true, subtitle = false))
        assertEquals(OIUCardText.Subtitle, cardText("Caption", null, direct = true, opener = false, subtitle = true))
        assertEquals(OIUCardText.Body.copy(muted = true), cardText("Text", null, direct = true, opener = false, subtitle = true))
        assertEquals(OIUCardText.Body, cardText("Text", "md", direct = true, opener = false, subtitle = false))
        assertNull(cardText("Text", "sm", direct = true, opener = false, subtitle = false))
        assertEquals(OIUCardText.LargeTitle, cardText("Title", "2xl", direct = true, opener = false, subtitle = false))
        assertNull(cardText("Title", "xl", direct = false, opener = false, subtitle = false))
    }

    @Test
    fun gridCarouselAndBoxRules() {
        assertEquals(2, gridColumns(null))
        assertEquals(3, gridColumns(2.5))
        assertEquals(12, gridColumns(40.0))
        assertEquals(1, gridColumns(-3.0))
        assertEquals(2, gridColumns(Double.NaN))
        assertEquals(3, gridTracks(390f, 3, 12f, null))
        assertEquals(2, gridTracks(390f, 3, 12f, 180f))
        assertEquals(1, gridTracks(300f, 3, 12f, 400f))
        assertEquals(3, gridTracks(1200f, 3, 12f, 100f))
        assertEquals(240.dp, carouselItemWidth(null))
        assertEquals(80.dp, carouselItemWidth(10.0))
        assertEquals(640.dp, carouselItemWidth(1000.0))
        assertEquals(232, carouselTarget(0, 1000, 232f, forward = true))
        assertEquals(0, carouselTarget(232, 1000, 232f, forward = false))
        assertEquals(696, carouselTarget(300, 1000, 232f, forward = true))
        assertEquals(232, carouselTarget(300, 1000, 232f, forward = false))
        assertEquals(1000, carouselTarget(900, 1000, 232f, forward = true))
        assertEquals(OIUFlexChild(grow = 1f), boxFlex(1.0, null))
        assertEquals(OIUFlexChild(grow = 0f), boxFlex(-2.0, null))
        assertEquals(OIUFlexChild(fixedWidth = true, ownWidth = true), boxFlex(null, OIULength.Px(110.0)))
        assertEquals(OIUFlexChild(ownWidth = true), boxFlex(null, OIULength.Css("50%")))
        assertEquals(OIUFlexChild(), boxFlex(null, OIULength.Css("auto")))
    }

    @Test
    fun thePanelGoesBelowOrAboveAndStaysInTheWindow() {
        val p = PanelPosition(gap = 8, edge = 12)
        val window = IntSize(400, 800)
        assertEquals(IntOffset(20, 138), p.calculatePosition(IntRect(20, 100, 60, 130), window, LayoutDirection.Ltr, IntSize(200, 100)))
        assertEquals(IntOffset(20, 592), p.calculatePosition(IntRect(20, 700, 60, 730), window, LayoutDirection.Ltr, IntSize(200, 100)))
        assertEquals(IntOffset(188, 138), p.calculatePosition(IntRect(350, 100, 390, 130), window, LayoutDirection.Ltr, IntSize(200, 100)))
        assertEquals(IntOffset(12, 138), p.calculatePosition(IntRect(0, 100, 40, 130), window, LayoutDirection.Ltr, IntSize(200, 100)))
        assertEquals(280.dp, panelMaxWidth(800.dp))
        assertEquals(266.dp, panelMaxWidth(290.dp))
    }
}
