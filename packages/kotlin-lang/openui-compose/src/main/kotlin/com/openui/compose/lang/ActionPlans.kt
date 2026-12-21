// Reading action plans the parser built.
package com.openui.compose

import com.openui.lang.OpenUIActionPlanValue

/** The first non-empty `@ToAssistant` message of [plan], or null. */
internal fun toAssistantMessage(plan: OpenUIActionPlanValue): String? =
    plan.steps.firstNotNullOfOrNull { (it as? com.openui.lang.ActionStep.ContinueConversation)?.message?.takeIf { m -> m.isNotEmpty() } }
