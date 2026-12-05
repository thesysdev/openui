package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * The state names of components the model gave no name: an inline Form and a control with no label
 * are named by their place in the message, so the name is the same however the message arrives.
 */
@RunWith(RobolectricTestRunner::class)
class PlaceNamesTest {
    private val forms = """
        root = Col([Form([Input("", "Name"), Button("Send A", @ToAssistant("A"))]), Form([Input("", "Name"), Button("Send B", @ToAssistant("B"))])])
    """.trimIndent() + "\n"

    private val bare = """
        root = Col([Input("hello"), Card([Input("there")]), Button("Send", @ToAssistant("Send"))])
    """.trimIndent() + "\n"

    @Test
    fun twoInlineFormsKeepTheirOwnValuesUnderTheirPlaces() = screen {
        show(forms)
        assertEquals(emptyList(), lastErrors.map { it.message })
        setText(textFields()[0], "Ann")
        setText(textFields()[1], "Bob")
        click("Send A")
        val a = actions.last().formState?.toJson().orEmpty()
        assertTrue(a.contains("\"form-0\"") && a.contains("Ann") && !a.contains("Bob"), a)
        click("Send B")
        val b = actions.last().formState?.toJson().orEmpty()
        assertTrue(b.contains("\"form-1\"") && b.contains("Bob") && !b.contains("Ann"), b)
    }

    @Test
    fun aStreamedMessageNamesItsFormsAsTheWholeOneDoes() {
        for (step in listOf(1, 7, 40)) screen {
            stream(forms, step)
            setText(textFields()[1], "Bob")
            click("Send B")
            val b = actions.last().formState?.toJson().orEmpty()
            assertTrue(b.contains("\"form-1\"") && b.contains("Bob"), "step $step: $b")
        }
    }

    @Test
    fun anInlineFormKeepsItsValuesWhenItsMessageIsStreamedAgain() = screen {
        show(forms)
        setText(textFields()[1], "Bob")
        stream(forms, 7)
        click("Send B")
        val b = actions.last().formState?.toJson().orEmpty()
        assertTrue(b.contains("\"form-1\"") && b.contains("Bob"), b)
        assertFalse(b.contains("form-0"), b)
    }

    @Test
    fun twoListItemsKeepTheirOwnValues() = screen {
        show(
            "root = Col([List([ListItem(\"x\", null, null, [Input(\"v1\")]), ListItem(\"y\", null, null, [Form([Input(\"\", \"Name\")])])," +
                " ListItem(\"z\", null, null, [Form([Input(\"\", \"Name\")])])]), Button(\"Send\", @ToAssistant(\"Send\"))])\n",
        )
        assertEquals(emptyList(), lastErrors.map { it.message })
        setText(textFields()[0], "one")
        setText(textFields()[1], "two")
        setText(textFields()[2], "three")
        click("Send")
        val state = actions.last().formState?.toJson().orEmpty()
        for (name in listOf("field-0-0-0", "form-0-1-0", "form-0-2-0")) assertTrue(state.contains("\"$name\""), state)
        for (value in listOf("one", "two", "three")) assertTrue(state.contains(value), state)
    }

    @Test
    fun aStreamedListWithNoMarkersDrawsItsItemsChildren() {
        val list = "root = Col([List([ListItem(\"p\", null, null, [Input(\"ii\")]), ListItem(\"q\", null, null, [Input(\"jj\")])], \"none\", true)])\n"
        for (step in listOf(1, 5, 7)) screen {
            stream(list, step)
            assertEquals(2, textFields().size, "step $step")
        }
    }

    @Test
    fun aStreamedListItemDrawsItsLastMarker() {
        for (step in listOf(1, 5, 40)) screen {
            stream("root = List([ListItem(\"a\", null, \"M1\")])\n", step)
            assertTrue(texts().contains("M1"), "step $step: ${texts()}")
        }
    }

    @Test
    fun aStreamedMessageOfNestedListsDrawsAsTheWholeOne() {
        val program = Render::class.java.getResource("/fixtures/Streaming/nested-lists.oui")!!.readText()
        val whole = screen { show(program); texts() to textFields().size }
        for (step in listOf(5, 13, 40)) screen {
            stream(program, step)
            assertEquals(whole, texts() to textFields().size, "step $step")
        }
    }

    @Test
    fun controlsWithNoLabelAreNamedByTheirPlaces() {
        for (step in listOf(0, 1, 9)) screen {
            if (step == 0) show(bare) else stream(bare, step)
            assertEquals(emptyList(), lastErrors.map { it.message })
            setText(textFields()[0], "one")
            setText(textFields()[1], "two")
            click("Send")
            val state = actions.last().formState?.toJson().orEmpty()
            assertTrue(state.contains("\"field-0\"") && state.contains("\"field-1-0\""), "step $step: $state")
            assertTrue(state.contains("one") && state.contains("two"), "step $step: $state")
        }
    }
}
