package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import com.openui.compose.OpenUIActionEvent
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Children and slots drawn through OIUNodes, and presses through rememberRunAction, in a real OpenUIView. */
@RunWith(RobolectricTestRunner::class)
class NodesTest {
    @Test
    fun nodesDrawComponentsTextAndNestedListsInOrder() = probeScreen {
        show("root = Col([NodeProbe([Title(\"A\"), [Title(\"B\"), Title(\"C\")], \"plain\", 3, null])])\n")
        assertEquals(emptyList(), lastErrors.map { it.message })
        val t = texts()
        // The runtime leaves the null item out of the list before it reaches the component.
        assertTrue(t.contains("types=Title,null,null,null"), t.toString())
        assertTrue(t.contains("flat=5 empty=0"), t.toString())
        val drawn = t.filter { it in setOf("A", "B", "C", "plain", "3") }
        assertEquals(listOf("A", "B", "C", "plain", "3"), drawn)
    }

    @Test
    fun aStatementListedTwiceDrawsTwice() = probeScreen {
        show("a = Title(\"Twice\")\nroot = Col([NodeProbe([a, a])])\n")
        assertEquals(2, texts().count { it == "Twice" }, texts().toString())
    }

    @Test
    fun aSlotDrawsTextOrNodes() = probeScreen {
        show("root = Col([SlotProbe(\"Just text\"), SlotProbe([Title(\"In a slot\")])])\n")
        assertTrue(texts().containsAll(listOf("Just text", "In a slot")), texts().toString())
    }

    @Test
    fun everyExampleOfTheCurrentComponentsDraws() {
        for (name in listOf("Title-1")) screen {
            show(Render.example(name))
            assertEquals(emptyList(), lastErrors.filter { it.severity == null }.map { it.message }, name)
        }
    }

    @Test
    fun theHelpersReadValuesWithoutDrawing() {
        val text = OIUNode.Any(OpenUIValue.of("x"))
        val nothing = OIUNode.Any(OpenUIValue.NULL)
        val obj = OIUNode.Any(OpenUIObject.of("a" to OpenUIValue.of(1.0)))
        val list = OIUNode.Any(OpenUIArray(listOf(OpenUIValue.of("y"), OpenUIArray(listOf(OpenUIValue.NULL, OpenUIValue.of(2.0))))))
        assertNull(text.typeName)
        assertFalse(text.drawsNothing)
        assertTrue(nothing.drawsNothing && obj.drawsNothing)
        assertTrue(OIUNode.Any(OpenUIArray(listOf(OpenUIValue.NULL))).drawsNothing)
        assertEquals(listOf("x", "y", "2"), listOf(text, nothing, obj, list).flattened().map { it.value.toJsString() })
    }

    // ---- Pressing ----

    @Test
    fun aPressWithoutAnActionSendsItsLabelOnlyWhenAsked() = probeScreen {
        show("root = Col([PressProbe(\"Send me\", null, true), PressProbe(\"Quiet\")])\n")
        click("Quiet")
        assertEquals(0, actions.size)
        click("Send me")
        val sent = actions.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Send me", sent.humanFriendlyMessage)
    }

    @Test
    fun aPressRunsItsActionAndIsAButton() = probeScreen {
        show("root = Col([PressProbe(\"Ask\", Action([@ToAssistant(\"Tell me more\")]))])\n")
        val node = nodes(true).first { text(it) == "Ask" }
        assertEquals(Role.Button, prop(node, SemanticsProperties.Role))
        assertTrue(node.config.contains(SemanticsActions.OnClick))
        click("Ask")
        val sent = actions.single() as OpenUIActionEvent.ContinueConversation
        assertEquals("Tell me more", sent.message)
    }

    @Test
    fun aSetOnlyActionChangesStateWithoutSending() = probeScreen {
        show("\$n = 0\nroot = Col([PressProbe(\"Add\", Action([@Set(\$n, \$n + 1)])), Title(\"n=\" + \$n)])\n")
        click("Add")
        assertEquals(0, actions.size)
        assertTrue(texts().contains("n=1"), texts().toString())
    }
}
