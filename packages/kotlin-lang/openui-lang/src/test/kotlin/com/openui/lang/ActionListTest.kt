package com.openui.lang

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/**
 * A plain list of actions in an `ActionExpression` prop is data the component receives as it is, with
 * no error (spec 1.0, section 6.3; case actions/011-action-list-is-data, which lang-core passes).
 */
class ActionListTest {
    /** spec/fixtures/1.0/library.json: `Button.action` is `ActionExpression`, `@CopyToClipboard` an action. */
    private val library = Library.fromJson(File("../../../spec/fixtures/1.0/library.json").readText())

    /** The parse errors and the evaluated `action` prop of the `save` Button. */
    private fun saveAction(action: String): Pair<List<String>, OpenUIValue?> {
        val result = library.parse("\$saved = false\nroot = Stack([save])\nsave = Button(\"Save\", $action)\n")
        val errors = result.meta.errors.map { "${it.code} ${it.statementId}" }
        val root = assertNotNull(result.evaluateRoot(EvaluationContext()))
        val button = assertNotNull((root.props["children"] as? OpenUIArray)?.array?.firstOrNull() as? OpenUIElement)
        return errors to button.props["action"]
    }

    /** The steps of each plan in a list, by kind. */
    private fun stepKinds(value: OpenUIValue?): List<List<String>> =
        (value as? OpenUIArray)?.array?.map { item ->
            (item as? OpenUIActionPlanValue)?.steps?.map { step ->
                when (step) {
                    is ActionStep.SetState -> "Set"
                    is ActionStep.ContinueConversation -> "ToAssistant"
                    is ActionStep.Custom -> step.name
                    else -> step.toString()
                }
            } ?: listOf("not a plan: ${item.toJson()}")
        } ?: emptyList()

    @Test
    fun aListOfActionsIsData() {
        val (errors, action) = saveAction("[@Set(\$saved, true), @ToAssistant(\"Saved\")]")
        assertEquals(emptyList(), errors)
        assertEquals(listOf(listOf("Set"), listOf("ToAssistant")), stepKinds(action))
    }

    @Test
    fun aListWithALibraryActionIsData() {
        val (errors, action) = saveAction("[@CopyToClipboard(\"x\"), Action([@ToAssistant(\"Saved\")])]")
        assertEquals(emptyList(), errors)
        assertEquals(listOf(listOf("CopyToClipboard"), listOf("ToAssistant")), stepKinds(action))
    }

    @Test
    fun aListWithOtherValuesIsStillAMismatch() {
        val (errors, action) = saveAction("[@Set(\$saved, true), \"Saved\"]")
        assertEquals(listOf("${OpenUIErrorCode.TypeMismatch} save"), errors)
        assertNull(action)
    }
}
