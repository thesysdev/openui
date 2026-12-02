package dev.openui.compose.runtime

import dev.openui.compose.LangRefType
import dev.openui.compose.LangStep
import dev.openui.compose.OpenUIActionPlanValue
import dev.openui.compose.OpenUIActionEvent
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUISession
import dev.openui.compose.OpenUIState
import dev.openui.compose.OpenUIValue
import dev.openui.compose.StepContinue
import dev.openui.compose.StepCustom
import dev.openui.compose.StepOpenUrl
import dev.openui.compose.StepReset
import dev.openui.compose.StepRun
import dev.openui.compose.StepSet
import dev.openui.compose.StepUnknown
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

/**
 * What a press runs (react-lang useOpenUIState triggerAction): an action plan step by step, or
 * with no plan a continue-conversation event with the label. Form state is read when each step
 * runs, so an earlier @Set is visible. A mutation step awaits its tool and halts the plan on
 * failure; a plan stops for good when its message is replaced or leaves (the session generation
 * moved). Store writes of one synchronous stretch are one refresh (queries evaluate once).
 */
internal class Actions(private val session: OpenUISession) {
    fun press(
        node: Node, label: String, action: OpenUIActionPlanValue?, validatesForm: Boolean, includesForm: Boolean,
        itemContext: OpenUIValue? = null, formNameOverride: String? = null, form: FormRef? = null,
    ) {
        // Nothing runs after the message left. While it streams a press still runs (react-lang triggerAction
        // blocks only a Cloud bundle); a component's `enabled` is what stops a real tap then.
        if (!session.isActive) return
        // An explicit form name (react-ui EditableTable's own) replaces the enclosing form; no form is validated.
        // [form]: the press comes from inside that form (OpenUIFormScope.submit), not the node's own.
        val scope = if (includesForm && formNameOverride == null) (form?.key ?: node.formScope) else null
        val formName = formNameOverride ?: if (includesForm) (form?.name ?: node.formName) else null
        if (validatesForm && scope != null && !session.forms.validate(scope)) return
        if (action == null) {
            // A list row's item goes as the params (react-ui withItemContext: triggerAction(label, form, {params: item})).
            session.transaction { emit(OpenUIActionEvent.ContinueConversation(label, null, formName, payload(formName), itemContext?.takeUnless { it.isNull })) }
            return
        }
        val generation = session.generation
        val steps = action.steps
        val suffix = itemContextSuffix(itemContext)
        session.scope.launch(start = CoroutineStart.UNDISPATCHED) { run(steps, formName, generation, suffix) }
    }

    private suspend fun run(steps: List<LangStep>, formName: String?, generation: Int, suffix: String?) {
        var i = 0
        while (i < steps.size) {
            var mutation: StepRun? = null
            session.transaction {
                while (i < steps.size) {
                    val step = steps[i++]
                    if (step is StepRun && step.refType == LangRefType.Mutation) { mutation = step; break }
                    runStep(step, formName, suffix)
                }
            }
            val m = mutation ?: return
            // A callback of the stretch above may have replaced or removed the message.
            if (generation != session.generation) return
            val args = session.mutationArgs(m.statementId) ?: return
            val ok = session.queries.fireMutation(m.statementId, args)
            if (!ok || generation != session.generation) return
        }
    }

    /** One step that does not await. An unknown step does nothing (react-lang's switch has no default). */
    private fun runStep(step: LangStep, formName: String?, suffix: String?) {
        when (step) {
            is StepRun -> session.queries.invalidate(listOf(step.statementId))
            is StepContinue -> emit(OpenUIActionEvent.ContinueConversation(step.message, withItemContext(step.context, suffix), formName, payload(formName)))
            // http and https only (as the iOS renderer): any other link is skipped silently and the plan goes on.
            is StepOpenUrl -> if (isWebUrl(step.url)) emit(OpenUIActionEvent.OpenUrl(step.url, formName, payload(formName)))
            is StepCustom -> emit(OpenUIActionEvent.Custom(step.name, step.params, formName, payload(formName)))
            is StepSet -> session.writeState(step.target, session.evaluate(step.valueAst))
            is StepReset -> for (t in step.targets) session.writeState(t, session.declaredDefault(t), pristine = true)
            is StepUnknown -> Unit
        }
    }

    private fun emit(event: OpenUIActionEvent) = session.queueAction(event)

    /**
     * react-lang getFormPayload: `{form: entry}` inside a form, else the whole state. A form without an
     * entry yet (untouched, or renamed by an edit) sends `{}`: only its own values, never the page
     * state or another form's entry (react-lang 1.2 sends the whole state; differs on purpose).
     */
    private fun payload(formName: String?): OpenUIState {
        val snapshot = session.store.snapshot
        if (!formName.isNullOrEmpty()) {
            val entry = snapshot[formName]
            return OpenUIState(if (entry is OpenUIObject) OpenUIObject.of(formName to entry) else OpenUIObject.EMPTY)
        }
        return OpenUIState(snapshot)
    }

    companion object {
        /**
         * An http or https URL (the scheme compared ignoring case), parsed as written by java.net.URI: the
         * only links `@OpenUrl` hands to the app. `javascript:`, `data:`, `mailto:`, a relative link, a
         * %-encoded scheme or one with leading spaces or control characters is not.
         */
        fun isWebUrl(url: String): Boolean {
            val scheme = try { java.net.URI(url).scheme } catch (e: java.net.URISyntaxException) { null } ?: return false
            return scheme.equals("http", ignoreCase = true) || scheme.equals("https", ignoreCase = true)
        }

        /** react-ui cardActionUtils formatItemContext: `Selected item: <JSON>`; null for no context or an empty object. */
        fun itemContextSuffix(itemContext: OpenUIValue?): String? {
            if (itemContext == null || itemContext.isNull) return null
            if (itemContext is OpenUIObject && itemContext.size == 0) return null
            return "Selected item: " + itemContext.toJson()
        }

        /** react-ui withItemContext on one ToAssistant step: the suffix as the context, or after the existing one on a new line. */
        fun withItemContext(context: OpenUIValue?, suffix: String?): OpenUIValue? {
            if (suffix == null) return context
            if (context == null || context.isNull) return OpenUIValue.of(suffix)
            val existing = context.stringOrNull() ?: context.toJson()
            return OpenUIValue.of("$existing\n$suffix")
        }

        /**
         * react-ui Button: a primary button (the default) validates its form before a plan with
         * @ToAssistant, a custom action or a mutation @Run, and always when it has no plan.
         */
        fun validates(variant: OpenUIValue?, action: OpenUIActionPlanValue?): Boolean {
            if (variant != null && !variant.isNull && variant.stringOrNull() != "primary" && isTruthy(variant)) return false
            val steps = action?.steps ?: return true
            return steps.any { it is StepContinue || it is StepCustom || (it is StepRun && it.refType == LangRefType.Mutation) }
        }
    }
}
