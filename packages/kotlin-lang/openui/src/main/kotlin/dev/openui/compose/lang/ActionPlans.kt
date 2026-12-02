// Action plans built in code (a public action constructor for tests and
// previews). Plans are built only by the parser, so these parse the one-step program the model
// would write; the plan is the same value a tapped button runs.
package dev.openui.compose

import dev.openui.lang.ActionPlan
import dev.openui.lang.EvaluationContext
import dev.openui.lang.PropValue

/** A tiny library with one component taking one action prop, parsed once. */
private val actionHost: LangLibrary by lazy {
    OpenUILibrary(listOf(OpenUIComponentDefinition("ActionHost", "", listOf(OpenUIProp.action("action"))) {}), root = "ActionHost").built.lang
}

/** The plan of `Action([<step>])`, where [step] is OpenUI Lang (strings JSON-escaped). */
internal fun planOf(step: String): OpenUIActionPlanValue {
    val root = actionHost.parse("root = ActionHost(Action([$step]))").evaluateRoot(EvaluationContext())
    return root?.props?.get("action") as? ActionPlan ?: error("action did not parse: $step")
}

/** [text] as an OpenUI Lang string literal. */
internal fun langString(text: String): String = PropValue.of(text).toJson()

/** The first non-empty `@ToAssistant` message of [plan], or null. */
internal fun toAssistantMessage(plan: OpenUIActionPlanValue): String? =
    plan.steps.firstNotNullOfOrNull { (it as? dev.openui.lang.ActionStep.ContinueConversation)?.message?.takeIf { m -> m.isNotEmpty() } }
