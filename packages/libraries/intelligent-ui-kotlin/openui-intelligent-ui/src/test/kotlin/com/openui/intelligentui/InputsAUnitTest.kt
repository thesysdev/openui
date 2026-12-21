package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.unit.dp
import com.openui.lang.OpenUIArray
import com.openui.compose.OpenUILibrary
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals

/** The inputs' pure logic, and what the model sees of them. */
@RunWith(RobolectricTestRunner::class)
class InputsAUnitTest {
    private val mine = listOf("Button", "IconButton", "Pressable", "Input", "TextArea", "Checkbox", "RadioGroup", "Form")

    private fun spec(json: String) = OpenUIValue.fromJson(json) as OpenUIObject
    private val expected = spec(javaClass.getResource("/fixtures/expected-spec.json")!!.readText())
    private val ours = spec(OpenUILibrary.IntelligentUI.specJson)

    private fun OpenUIObject.obj(key: String): OpenUIObject = this[key] as OpenUIObject

    /** JSON with sorted keys and zod's `id` left out, as SpecParityTest compares. */
    private fun canonical(v: OpenUIValue): String = when (v) {
        is OpenUIObject -> v.keys.filter { it != "id" }.sorted().joinToString(",", "{", "}") { OpenUIValue.of(it).toJson() + ":" + canonical(v[it]!!) }
        is OpenUIArray -> v.items.joinToString(",", "[", "]") { canonical(it) }
        else -> v.toJson()
    }

    @Test
    fun theseComponentsAreUpstreamsInSpecAndSchema() {
        for (name in mine) {
            assertEquals(canonical(expected.obj("components")[name]!!), canonical(ours.obj("components")[name]!!), name)
            val defs = { s: OpenUIObject -> s.obj("schema").obj("\$defs") }
            assertEquals(canonical(defs(expected)[name]!!), canonical(defs(ours)[name]!!), "\$defs.$name")
        }
        for (shared in listOf("Rules", "ActionExpression")) {
            assertEquals(canonical(expected.obj("schema").obj("\$defs")[shared]!!), canonical(ours.obj("schema").obj("\$defs")[shared]!!), shared)
        }
    }

    @Test
    fun theInputsGroupHasUpstreamsNotesAndOrder() {
        fun group(s: OpenUIObject) = (s["componentGroups"] as OpenUIArray).items.map { it as OpenUIObject }.first { it["name"]?.stringOrNull() == "Inputs" }
        val theirs = group(expected)
        val mineGroup = group(ours)
        assertEquals(canonical(theirs["notes"]!!), canonical(mineGroup["notes"]!!))
        assertEquals(canonical(theirs["components"]!!), canonical(mineGroup["components"]!!))
    }

    @Test
    fun aNumberFieldParsesAsJavaScriptsNumber() {
        assertEquals(InputNumber.Empty, InputNumber.parse(""))
        assertEquals(InputNumber.Empty, InputNumber.parse("  \t"))
        assertEquals(InputNumber.Parsed(12.0), InputNumber.parse(" 12 "))
        assertEquals(InputNumber.Parsed(1.0), InputNumber.parse("1."))
        assertEquals(InputNumber.Parsed(0.5), InputNumber.parse(".5"))
        assertEquals(InputNumber.Parsed(-3.0), InputNumber.parse("-3"))
        assertEquals(InputNumber.Parsed(1250.0), InputNumber.parse("1,250"))
        assertEquals(InputNumber.Parsed(16.0), InputNumber.parse("0x10"))
        assertEquals(InputNumber.Parsed(1000.0), InputNumber.parse("1e3"))
        // Commas alone are removed to nothing, which Number reads as 0.
        assertEquals(InputNumber.Parsed(0.0), InputNumber.parse(","))
        for (draft in listOf("-", "+", ".", "1e", "abc", "Infinity", "1.2.3", "0x", "--1")) {
            assertEquals(InputNumber.Invalid, InputNumber.parse(draft), draft)
        }
    }

    @Test
    fun anInputValueShowsAsJavaScriptPrintsIt() {
        assertEquals("4", OIUInputValue.Number(4.0).text)
        assertEquals("4.5", OIUInputValue.Number(4.5).text)
        assertEquals("1e+21", OIUInputValue.Number(1e21).text)
        assertEquals("hi", OIUInputValue.Text("hi").text)
    }

    @Test
    fun aTextAreaIsTwoToTwentyRows() {
        assertEquals(3, textAreaLines(null))
        assertEquals(2, textAreaLines(0.0))
        assertEquals(20, textAreaLines(99.0))
        assertEquals(3, textAreaLines(2.5), "halves round up")
        assertEquals(4, textAreaLines(4.0))
        assertEquals(3, textAreaLines(Double.NaN))
        assertEquals(3, textAreaLines(Double.POSITIVE_INFINITY))
    }

    @Test
    fun optionsAreTextsOrObjects() {
        assertEquals(
            listOf(OIUOptionItem("a", "a"), OIUOptionItem("b", "Bee")),
            listOf(OIUOption.Text("a"), OIUOption.Item("b", "Bee")).items(),
        )
        assertEquals(
            listOf(OIUOptionItem("x", "x"), OIUOptionItem("y", "Why", "because"), OIUOptionItem("z", "Zed")),
            listOf(OIUChoice.Text("x"), OIUChoice.Item("y", "Why", "because"), OIUChoice.Item("z", "Zed", "")).items(),
        )
    }

    @Test
    fun radioCardsFillColumnsAtLeast200Wide() {
        assertEquals(1, cardColumns(150.dp, 8.dp))
        assertEquals(1, cardColumns(407.dp, 8.dp))
        assertEquals(2, cardColumns(408.dp, 8.dp))
        assertEquals(3, cardColumns(640.dp, 8.dp))
    }

    @Test
    fun buttonLooksFollowTheVariantSizeAndColour() {
        val c = IntelligentTheme.Light.colors
        val rest = OIUPressState(pressed = false, hovered = false, focused = false)
        val hover = rest.copy(hovered = true)
        assertEquals(c.ink, OIUButtonLook().fill(c, rest))
        assertEquals(c.inkHover, OIUButtonLook().fill(c, hover))
        assertEquals(c.onInk, OIUButtonLook().content(c))
        assertEquals(c.danger, OIUButtonLook(color = OIUButtonColor.danger).fill(c, rest))
        assertEquals(c.canvas, OIUButtonLook(color = OIUButtonColor.danger).content(c))
        assertEquals(c.danger, OIUButtonLook(OIUButtonVariant.outline, color = OIUButtonColor.danger).content(c))
        assertEquals(c.canvas, OIUButtonLook(OIUButtonVariant.outline).fill(c, rest))
        assertEquals(c.border, OIUButtonLook(OIUButtonVariant.outline).border(c))
        assertEquals(c.surface, OIUButtonLook(OIUButtonVariant.soft).fill(c, rest))
        assertEquals(c.pressed, OIUButtonLook(OIUButtonVariant.soft).fill(c, hover))
        assertEquals(null, OIUButtonLook(OIUButtonVariant.ghost).fill(c, rest))
        assertEquals(10.dp, OIUButtonLook(OIUButtonVariant.ghost, OIUButtonSize.lg).horizontalPadding)
        assertEquals(32.dp, OIUButtonLook(size = OIUButtonSize.sm).minHeight)
        assertEquals(44.dp, OIUButtonLook(size = OIUButtonSize.lg).minHeight)
    }

    @Test
    fun aPressableTileWashesAndScalesUnlessItIsAChecklist() {
        val rest = OIUPressState(pressed = false, hovered = false, focused = false)
        val tile = OIUPressableLook(selected = true, checklist = false)
        assertEquals(0.06f, tile.wash(rest, enabled = true))
        assertEquals(0.08f, tile.wash(rest.copy(pressed = true), enabled = true))
        assertEquals(0.98f, tile.scale(rest.copy(pressed = true), enabled = true))
        assertEquals(1f, tile.scale(rest.copy(pressed = true), enabled = false))
        val line = OIUPressableLook(selected = true, checklist = true)
        assertEquals(0f, line.wash(rest, enabled = true))
        assertEquals(1f, line.scale(rest.copy(hovered = true), enabled = true))
        assertEquals(false, line.badge)
    }
}
