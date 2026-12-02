// Reading action plans the parser built.
package dev.openui.compose

/** The first non-empty `@ToAssistant` message of [plan], or null. */
internal fun toAssistantMessage(plan: OpenUIActionPlanValue): String? =
    plan.steps.firstNotNullOfOrNull { (it as? dev.openui.lang.ActionStep.ContinueConversation)?.message?.takeIf { m -> m.isNotEmpty() } }
