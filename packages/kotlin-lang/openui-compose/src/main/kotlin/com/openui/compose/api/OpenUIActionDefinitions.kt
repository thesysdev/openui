// Custom actions, library functions and typed action handlers (react-lang defineAction, defineFunction;
// the typed developer API). `@OpenUIAction` / `@OpenUIFunction` declarations become the definitions
// below through openui-ksp.
package com.openui.compose

import androidx.compose.runtime.Stable
import androidx.compose.runtime.CompositionLocal
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIActionPlanValue
import com.openui.lang.OpenUIFunctionImpl
import com.openui.lang.OpenUIInternalApi

/**
 * A custom action your library declares (react-lang `defineAction`): the model writes `@Name(params)`
 * as a step of an action plan, and a press delivers it to the app. Not to be confused with
 * [OpenUIActionPlan] (the callable handle a component takes) or [OpenUIActionPlanValue] (the plan the
 * model wrote, as a value). [params] are its positional params, in order; [decode] reads the params
 * the model wrote into a [T], what a typed handler takes ([openUIActions]); null when they do not fit.
 * openui-ksp generates one per `@OpenUIAction` class, `<Name>Action`: `@OpenUIAction data class
 * CopyToClipboard(...)` gives `CopyToClipboardAction`, which a library lists
 * (`actions = listOf(CopyToClipboardAction)`) and the app handles
 * (`openUIActions { on(CopyToClipboardAction) { ... } }`).
 */
public class OpenUIActionDefinition<T : Any> @OpenUIInternalApi constructor(
    public val name: String,
    public val description: String = "",
    @property:OpenUIInternalApi public val params: List<OpenUIProp>,
    public val decode: (OpenUIObject) -> T?,
) {
    override fun toString(): String = "OpenUIActionDefinition($name)"
}

/**
 * A library function (react-lang `defineFunction`): the model calls `@Name(args)` in an expression.
 * [params] are its positional params, [returns] its result type in the prompt (`→ string`), and
 * [implementation] runs it with the args by name (a throw, or a result it cannot encode, is a null
 * result). openui-ksp generates one per `@OpenUIFunction` function (`<Name>Function`).
 */
public class OpenUIFunctionDefinition @OpenUIInternalApi constructor(
    public val name: String,
    public val description: String = "",
    @property:OpenUIInternalApi public val params: List<OpenUIProp>,
    @property:OpenUIInternalApi public val returns: OpenUIPropType? = null,
    public val implementation: OpenUIFunctionImpl,
) {
    override fun toString(): String = "OpenUIFunctionDefinition($name)"
}

/**
 * An action prop as a callable handle (what a typed component takes as `onBook: OpenUIActionPlan?`,
 * null when the model wrote no action): calling it runs the plan the
 * model wrote ([OpenUIActionPlanValue]) with the plan's own `@ToAssistant` message (else the
 * component's name) as the press label, also while the message streams (react-lang; a control that
 * should not take a tap then reads [LocalOpenUIIsStreaming]). A press while the plan's mutation is
 * loading does nothing (react-lang). To choose the label or validate the enclosing form first, pass it to [LocalOpenUITrigger].
 */
@Stable
public class OpenUIActionPlan internal constructor(
    internal val plan: OpenUIActionPlanValue?,
    private val label: String,
    private val owner: Any,
    private val start: (label: String, validateForm: Boolean, form: com.openui.compose.runtime.FormRef?, itemContext: OpenUIValue?) -> Unit,
) : () -> Unit {
    override fun invoke() { start(label, false, null, null) }

    /**
     * Runs the plan with the press label [label]; [validateForm] validates the enclosing form first
     * (react-ui Button's rule, see [OpenUITrigger]). [form] is the form the press comes from (an
     * `OpenUIForm`), when it is not the component's own. [itemContext]: see [OpenUITrigger].
     */
    internal fun run(label: String, validateForm: Boolean, form: com.openui.compose.runtime.FormRef? = null, itemContext: OpenUIValue? = null) {
        start(label, validateForm, form, itemContext)
    }

    // The owner is one component instance and prop (a preview's own object); the start function
    // follows from it, the plan and the label.
    override fun equals(other: Any?): Boolean = other is OpenUIActionPlan && other.owner == owner && other.plan == plan &&
        other.label == label
    override fun hashCode(): Int = owner.hashCode() * 31 + label.hashCode()

    public companion object {
        /**
         * An action prop for a `@Preview` or a test: calling it runs [run].
         * `Panel("Title", onPress = OpenUIActionPlan.preview { })`.
         */
        public fun preview(run: () -> Unit = {}): OpenUIActionPlan =
            OpenUIActionPlan(null, "", Any()) { _, _, _, _ -> run() }
    }
}

/**
 * Presses an action from a component's own control (react-lang `useTriggerAction`:
 * `triggerAction(label, formName, action)`, the form name read from the context):
 * `LocalOpenUITrigger.current("Book", onBook, validateForm = true)`. With [action] it runs that plan
 * with [label] as the press label; without one (the model wrote none) it sends [label] as the next
 * user message; either way with the enclosing form's name and state.
 *
 * [validateForm] is react-ui Button's rule for a primary button: the enclosing form is validated
 * first (and nothing runs when a field fails) when there is no plan, or the plan has a `@ToAssistant`
 * step, a custom action or a mutation `@Run`; a plan of only `@Set`, `@Reset`, query `@Run` or
 * `@OpenUrl` steps runs without validation.
 *
 * [itemContext] is react-ui cardActionUtils `withItemContext` for one item of a list of cards: each
 * `@ToAssistant` step of the plan gets `Selected item: <JSON of itemContext>` as its context (after
 * an existing one, on a new line); other steps are unchanged; null or an empty object changes nothing.
 * It runs also while the message streams (react-lang triggerAction); a control that should not take a
 * tap then reads [LocalOpenUIIsStreaming].
 */
@Stable
public fun interface OpenUITrigger {
    public operator fun invoke(label: String, action: OpenUIActionPlan?, validateForm: Boolean, itemContext: OpenUIValue?)

    /** [invoke] without an item context (a fun interface method cannot default a parameter). */
    public operator fun invoke(label: String, action: OpenUIActionPlan?, validateForm: Boolean) { invoke(label, action, validateForm, null) }
}

/**
 * The [OpenUITrigger] of the OpenUI component being drawn (provided around every `@OpenUIComponent`).
 * Outside an OpenUI message (a preview, a test) it calls the action's preview handler. Static: a
 * component's trigger is the same (equal) on every run, so it never changes under its content.
 */
public val LocalOpenUITrigger: CompositionLocal<OpenUITrigger> get() = ProvidedOpenUITrigger
internal val ProvidedOpenUITrigger: ProvidableCompositionLocal<OpenUITrigger> =
    staticCompositionLocalOf { OpenUITrigger { _, action, _, _ -> action?.invoke() } }

/** True while the message streams (react-lang `useIsStreaming`); false outside an OpenUI message. */
public val LocalOpenUIIsStreaming: CompositionLocal<Boolean> get() = ProvidedOpenUIIsStreaming
internal val ProvidedOpenUIIsStreaming: ProvidableCompositionLocal<Boolean> = compositionLocalOf { false }

/**
 * True while a query of the message is fetching (react-lang `useIsQueryLoading`): its first fetch, and
 * a refetch too (a refresh, a changed argument), while the last result is still shown; false outside
 * an OpenUI message. To show a placeholder only until the first result, check that there is no data
 * yet as well (the react dashboard library's `useFirstFetch`).
 */
public val LocalOpenUIQueryLoading: CompositionLocal<Boolean> get() = ProvidedOpenUIQueryLoading
internal val ProvidedOpenUIQueryLoading: ProvidableCompositionLocal<Boolean> = compositionLocalOf { false }

/**
 * The message's query state (react-lang `useRendererQuery()`, Swift `@Environment(\.openUIQuery)`):
 * `isLoading`, the failed queries' `errors`, `isRetrying`, `retry()` and `refresh`, the same as [OpenUIViewScope.query],
 * readable inside a component. Outside an OpenUI message: not loading, no errors, `retry()` does nothing and `refresh` is null.
 */
public val LocalOpenUIQuery: CompositionLocal<OpenUIQueryState> get() = ProvidedOpenUIQuery
internal val ProvidedOpenUIQuery: ProvidableCompositionLocal<OpenUIQueryState> = compositionLocalOf { OpenUIQueryState.Idle }

/**
 * Typed handlers for custom actions, passed to [OpenUIView] as `actions`. A handler consumes its
 * action: it does not reach `onAction`. A custom action without a handler (or whose params do not
 * decode) reaches `onAction` as [OpenUIActionEvent.Custom].
 */
public class OpenUIActionHandlers internal constructor(internal val handlers: Map<String, OpenUIActionHandler<*>>) {
    /** Runs the handler of [event]'s action; false when none takes it. */
    internal fun handle(library: OpenUILibrary, event: OpenUIActionEvent.Custom): Boolean {
        val def = library.actionDefinitions[event.name] ?: return false
        val handler = handlers[event.name] ?: return false
        // The handler is for the action the library lists (the same generated value), not another of the same name.
        if (handler.action !== def) return false
        return handler.handle(event.params as? OpenUIObject ?: OpenUIObject.Empty)
    }
}

/** One typed handler: [action] and what runs with its decoded params. */
internal class OpenUIActionHandler<T : Any>(val action: OpenUIActionDefinition<T>, private val run: (T) -> Unit) {
    /** Decodes [params] and runs the handler; false when they do not decode. */
    fun handle(params: OpenUIObject): Boolean {
        val value = action.decode(params) ?: return false
        run(value)
        return true
    }
}

/** Builds [OpenUIActionHandlers]: `on(CopyToClipboardAction) { copy(it.text) }`. */
public class OpenUIActionHandlersBuilder internal constructor() {
    internal val handlers: LinkedHashMap<String, OpenUIActionHandler<*>> = LinkedHashMap()

    /**
     * Handles [action] (a generated `<Name>Action`): [handler] gets the params the model wrote as a
     * [T]. A later handler for the same action replaces an earlier one.
     */
    public fun <T : Any> on(action: OpenUIActionDefinition<T>, handler: (T) -> Unit) {
        handlers[action.name] = OpenUIActionHandler(action, handler)
    }
}

/** Typed custom-action handlers for [OpenUIView]: `actions = openUIActions { on(CopyToClipboardAction) { ... } }`. */
public fun openUIActions(build: OpenUIActionHandlersBuilder.() -> Unit): OpenUIActionHandlers =
    OpenUIActionHandlers(OpenUIActionHandlersBuilder().apply(build).handlers.toMap())

/** lang-core's built-in calls and reserved names: a library function or action cannot take one. */
internal val BUILTIN_CALL_NAMES: Set<String> = setOf(
    "Count", "First", "Last", "Sum", "Avg", "Min", "Max", "Sort", "Filter", "Round", "Abs", "Floor", "Ceil", "Each",
    "Run", "ToAssistant", "OpenUrl", "Set", "Reset", "Action", "Query", "Mutation",
)
