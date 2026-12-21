package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Density
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIActionEvent
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIView
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** Button, IconButton, Pressable, Form, Input, TextArea, Checkbox and RadioGroup drawn in a real OpenUIView. */
@RunWith(RobolectricTestRunner::class)
class InputsATest {
    private fun Screen.title(prefix: String): String = texts().firstOrNull { it.startsWith(prefix) } ?: error("no '$prefix' in ${texts()}")

    private fun Screen.focus(n: SemanticsNode) {
        n.config[SemanticsActions.RequestFocus].action?.invoke()
        frames()
    }

    private fun Screen.clickable(label: String): SemanticsNode =
        nodes(true).first { label(it).contains(label) && it.config.contains(SemanticsActions.OnClick) }

    private fun Screen.field(n: SemanticsNode): String = prop(n, SemanticsProperties.EditableText)?.text ?: ""

    private fun SemanticsNode.enabled(): Boolean = !config.contains(SemanticsProperties.Disabled)

    // ---- The gallery ----

    @Test
    fun everyExampleOfTheseComponentsDrawsWithoutAnError() {
        val examples = listOf("Button-1", "Button-2", "IconButton-1", "Pressable-1", "Pressable-2", "Form-1", "Input-1", "TextArea-1", "Checkbox-1", "RadioGroup-1")
        for (name in examples) screen {
            show(Render.example(name))
            assertEquals(emptyList(), lastErrors.map { "${it.component}: ${it.message}" }, name)
        }
    }

    @Test
    fun theExamplesDrawTheirControls() = screen {
        show(Render.example("RadioGroup-1"))
        // Its root is a Col, so the three groups draw: the labels, the options and the chosen ones.
        val t = texts()
        assertTrue(t.containsAll(listOf("Pace", "Relaxed", "Packed", "Room", "Single", "Double", "Suite", "Meals", "Basic", "Breakfast only")), t.toString())
        val chosen = nodes(true).filter { prop(it, SemanticsProperties.Selected) == true }.map { label(it) }
        assertEquals(listOf("Relaxed", "Double", "Basic Breakfast only"), chosen)
    }

    // ---- Button ----

    @Test
    fun aButtonRunsItsActionSendsItsLabelWithoutOneAndDoesNothingWhenDisabled() = screen {
        show(
            """
            root = Col([Button("Add one", @Set(${'$'}n, ${'$'}n + 1), "solid", "primary", "md", "plus"), Button("Off", @Set(${'$'}n, 99), "outline", null, null, null, true), Button("Plan another day", null, "ghost"), Title("n=" + ${'$'}n)])
            ${'$'}n = 0
            """.trimIndent(),
        )
        click("Add one")
        click("Add one")
        assertEquals("n=2", title("n="))
        val off = clickable("Off")
        assertFalse(off.enabled(), "a disabled button is disabled for accessibility too")
        assertEquals(Role.Button, prop(off, SemanticsProperties.Role))
        assertTrue(actions.isEmpty())
        click("Plan another day")
        val sent = actions.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Plan another day", sent.message)
    }

    // ---- IconButton ----

    @Test
    fun anIconButtonIsReadAsItsLabelAndNeedsAnAction() = screen {
        show(
            """
            root = Col([IconButton("plus", @Set(${'$'}g, ${'$'}g + 1), "More"), IconButton("star", null, null, "solid"), Title("g=" + ${'$'}g)])
            ${'$'}g = 4
            """.trimIndent(),
        )
        click("More")
        assertEquals("g=5", title("g="))
        // Without a label it is read as its icon's name; without an action a press sends nothing.
        click("star")
        assertTrue(actions.isEmpty())
        assertEquals("g=5", title("g="))
    }

    // ---- Pressable ----

    @Test
    fun aPressableRunsItsActionAndShowsItsSelection() = screen {
        show(
            """
            root = Col([Pressable([Title("Info")], @Set(${'$'}pick, "Info"), ${'$'}pick == "Info", 2, "surface", "lg"), Pressable([Title("Danger")], @Set(${'$'}pick, "Danger"), ${'$'}pick == "Danger"), Pressable([Title("Inert")]), Title("Picked: " + ${'$'}pick)])
            ${'$'}pick = "Info"
            """.trimIndent(),
        )
        fun selected(label: String) = prop(clickable(label), SemanticsProperties.Selected)
        assertEquals(true, selected("Info"))
        assertEquals(false, selected("Danger"))
        click("Danger")
        assertEquals("Picked: Danger", title("Picked"))
        assertEquals(true, selected("Danger"))
        click("Inert")
        assertTrue(actions.isEmpty())
    }

    @Test
    fun aPressablesMessageIsTheTextItShows() {
        Screen(library = InputsAProbes).use { s ->
            s.show(
                """
                root = Col([PressTextProbe([Title("Pasta"), Col([Title("400 g   spaghetti"), Button("Add", null), Pressable([Title("inner")])]), Input("", "Email"), IconButton("x", null, "Close")])])
                """.trimIndent(),
            )
            assertTrue(s.texts().contains("press=Pasta 400 g spaghetti Add inner Email"), s.texts().toString())
        }
    }

    // ---- Input and TextArea ----

    @Test
    fun typingWritesTheVariableAndANumberFieldStoresNumbersAndNullWhenEmptied() = screen {
        show(
            """
            root = Col([Input(${'$'}name, "Name", "text", "Your name"), Input(${'$'}people, "People", "number"), TextArea(${'$'}note, "Note", null, 4), Title("name=" + ${'$'}name), Title("people=" + ${'$'}people), Title("note=" + ${'$'}note)])
            ${'$'}name = ""
            ${'$'}people = 4
            ${'$'}note = "Leave it"
            """.trimIndent(),
        )
        val (name, people, note) = textFields()
        assertEquals("Name", description(name), "a field is read as its label")
        assertEquals("4", field(people), "a number shows as JavaScript prints it")
        setText(name, "Ada")
        assertEquals("name=Ada", title("name="))
        setText(people, "12")
        assertEquals("people=12", title("people="))
        // A draft that does not parse yet keeps the last number; "1." stores 1 and shows as typed.
        setText(people, "-")
        assertEquals("people=12", title("people="))
        setText(people, "1.")
        assertEquals("people=1", title("people="))
        assertEquals("1.", field(textFields()[1]))
        setText(people, "1,250")
        assertEquals("people=1250", title("people="))
        setText(people, "")
        // Emptied, the variable is cleared as react-lang's setValue(null) clears a ${'$'}variable: it reads as unset.
        assertEquals("people=", title("people="), "an emptied number field holds no number")
        assertEquals("", field(textFields()[1]))
        setText(note, "Leave it by the door")
        assertEquals("note=Leave it by the door", title("note="))
    }

    @Test
    fun aRequiredFieldInAFormShowsItsMarkValidatesOnBlurAndOnSend() = screen {
        show(
            """
            root = Col([form, Input(${'$'}free, "Outside", "text", null, {required: true})])
            form = Form([Input(${'$'}email, "Email", "text", "you@example.com", {required: true, email: true}), TextArea(${'$'}tip, "Your tip", null, 3, {required: true, minLength: 10}), Button("Send", @ToAssistant("Send my tip"))])
            ${'$'}email = ""
            ${'$'}tip = ""
            """.trimIndent(),
        )
        val t = texts()
        assertTrue(t.contains("Email*") && t.contains("Your tip*"), "a required field in a form is marked: $t")
        assertTrue(t.contains("Outside"), "outside a form there is no mark: $t")
        // Focus, then leave: the field's rules are checked.
        val (email, tip) = textFields()
        focus(email)
        focus(tip)
        assertTrue(texts().contains("This field is required"), texts().toString())
        // An edit clears the error.
        setText(textFields()[0], "ada")
        assertFalse(texts().contains("This field is required"), texts().toString())
        // Send checks every field: nothing is sent while one fails.
        click("Send")
        assertTrue(actions.isEmpty())
        assertTrue(texts().contains("Please enter a valid email"), texts().toString())
        assertNotNull(nodes().firstOrNull { prop(it, SemanticsProperties.Error) != null }, "the error is announced")
        setText(textFields()[0], "ada@example.com")
        setText(textFields()[1], "Look into the tram times")
        click("Send")
        val sent = actions.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Send my tip", sent.message)
        assertEquals("form", sent.formName)
        // The values live in their ${'$'}variables, which the page state carries.
    }

    @Test
    fun aFormsClosingButtonSitsTheActionGapUnderTheFields() = screen {
        show("root = Col([Form([Input(${'$'}a), Input(${'$'}b), Button(\"Send\")])])\n")
        val fields = textFields()
        val button = clickable("Send")
        val density = 2f
        val fieldGap = (fields[1].boundsInRoot.top - fields[0].boundsInRoot.bottom) / density
        val actionGap = (button.boundsInRoot.top - fields[1].boundsInRoot.bottom) / density
        assertEquals(24f, fieldGap, 1f)
        assertEquals(40f, actionGap, 1f)
        assertEquals(40f, fields[0].boundsInRoot.height / density, 1f, "a field is 40dp tall")
    }

    // ---- Checkbox ----

    @Test
    fun aCheckboxTogglesAndARequiredOneBlocksTheSend() = screen {
        show(
            """
            root = Col([Checkbox(${'$'}milk, "Buy milk", true), Title("milk=" + ${'$'}milk), form])
            form = Form([Checkbox(${'$'}terms, "I agree", false, {required: true}), Button("Send")])
            ${'$'}milk = false
            """.trimIndent(),
        )
        val box = clickable("Buy milk")
        assertEquals(Role.Checkbox, prop(box, SemanticsProperties.Role))
        assertEquals(ToggleableState.Off, prop(box, SemanticsProperties.ToggleableState))
        click("Buy milk")
        assertEquals("milk=true", title("milk="))
        assertEquals(ToggleableState.On, prop(clickable("Buy milk"), SemanticsProperties.ToggleableState))
        click("Send")
        assertTrue(actions.isEmpty(), "an unticked required box blocks the send")
        assertTrue(texts().contains("This field is required"), texts().toString())
        click("I agree")
        assertFalse(texts().contains("This field is required"), "a change clears the error")
        click("Send")
        assertEquals(listOf("Send"), actions.map { it.humanFriendlyMessage })
    }

    // ---- RadioGroup ----

    @Test
    fun aRadioGroupDrawsItsThreeVariantsAndAPickWritesTheValue() = screen {
        show(
            """
            root = Col([list, pills, cards, Title("size=" + ${'$'}size + " plan=" + ${'$'}plan + " speed=" + ${'$'}speed)])
            list = RadioGroup(${'$'}size, [{value: "s", label: "Small"}, {value: "large", label: "Large", description: "For four"}], "Size")
            pills = RadioGroup(${'$'}speed, ["Slow", "Fast"], null, "pills")
            cards = RadioGroup(${'$'}plan, [{value: "free", label: "Free", description: "Basics"}, {value: "pro", label: "Pro", description: "Everything"}], "Plan", "cards")
            ${'$'}size = "s"
            ${'$'}plan = ""
            ${'$'}speed = ""
            """.trimIndent(),
        )
        assertEquals(Role.RadioButton, prop(clickable("Large"), SemanticsProperties.Role))
        click("Large For four")
        click("Fast")
        click("Pro Everything")
        assertEquals("size=large plan=pro speed=Fast", title("size="))
        assertEquals(true, prop(clickable("Pro"), SemanticsProperties.Selected))
        assertEquals(false, prop(clickable("Free"), SemanticsProperties.Selected))
    }

    @Test
    fun aRequiredRadioGroupInAFormShowsItsErrorUntilAPick() = screen {
        show(
            """
            root = Col([Form([RadioGroup("", ["Relaxed", "Packed"], "Pace", "pills", {required: true}), Button("Plan my trip", @ToAssistant("Tailor my trip"))])])
            """.trimIndent(),
        )
        assertTrue(texts().contains("Pace*"), texts().toString())
        click("Plan my trip")
        assertTrue(actions.isEmpty())
        assertTrue(texts().contains("This field is required"), texts().toString())
        click("Packed")
        assertFalse(texts().contains("This field is required"), texts().toString())
        click("Plan my trip")
        val sent = actions.single()
        assertTrue(sent.formState?.toJson().orEmpty().contains("Packed"), sent.formState?.toJson())
    }

    // ---- Streaming ----

    @Test
    fun everyControlIsDisabledWhileTheMessageStreams() {
        val program = """
            root = Col([Button("Go", @Set(${'$'}n, 1)), IconButton("plus", @Set(${'$'}n, 2), "More"), Pressable([Title("Tile")], @Set(${'$'}n, 3)), Input(${'$'}t, "Name"), TextArea(${'$'}a, "Note"), Checkbox(${'$'}c, "Done"), RadioGroup(${'$'}r, ["One", "Two"], "Pick"), Title("n=" + ${'$'}n)])
            ${'$'}n = 0
            """.trimIndent() + "\n"
        fun controls(streaming: Boolean): List<SemanticsNode> {
            val scene = RenderScene(780, 4000, Density(2f)) { OpenUIView(program, streaming, OpenUILibrary.IntelligentUI) }
            try {
                repeat(3) { scene.render(it * 16_000_000L) }
                return scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = true) }
                    .filter { it.config.contains(SemanticsActions.OnClick) || it.config.contains(SemanticsActions.SetText) }
            } finally {
                scene.close()
            }
        }
        val live = controls(streaming = true)
        assertEquals(8, live.size, live.map { it.config.getOrNull(SemanticsProperties.ContentDescription) }.toString())
        assertTrue(live.all { it.config.contains(SemanticsProperties.Disabled) }, "while streaming every control waits")
        assertTrue(controls(streaming = false).none { it.config.contains(SemanticsProperties.Disabled) })
    }
}

// Shows the press message a Pressable would send for its children.
@OpenUIName("PressTextProbe")
@OpenUIComponent
@Composable
internal fun OIUPressTextProbe(children: List<OIUNode>, modifier: Modifier = Modifier) {
    Column(modifier) { BasicText("press=" + pressText(children)) }
}

internal val InputsAProbes: OpenUILibrary by lazy { OpenUILibrary.IntelligentUI.extend(components = listOf(OIUPressTextProbeComponent)) }
