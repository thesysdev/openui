package com.openui.compose

import androidx.compose.runtime.Composable
import com.openui.lang.OpenUIInternalApi

/**
 * One component of a library (react-lang defineComponent: name, description, props schema, view).
 * openui-ksp generates one per `@OpenUIComponent` function and `@OpenUIModel` class: the companion
 * object of the generated `<Name>Component` (or `<Name>Model`) extends this class, so
 * `listOf(FlightCardComponent)` lists it. Apps and libraries never construct one: the constructor and
 * the props and content it holds are what the generated code targets.
 *
 * [model] marks an `@OpenUIModel`: its parent reads it, and it draws nothing on its own (react-ui
 * ListItem, Col, chart series).
 */
public open class OpenUIComponentDefinition @OpenUIInternalApi constructor(
    public val name: String,
    public val description: String = "",
    @property:OpenUIInternalApi public val props: List<OpenUIProp>,
    @property:OpenUIInternalApi public val model: Boolean = false,
    @property:OpenUIInternalApi public val content: @Composable (OpenUIComponentContext) -> Unit,
) {
    /** True for the empty placeholder registered for a library component without a view. */
    internal var isPlaceholder: Boolean = false
        private set

    /** The declared prop called [name], or null. */
    internal fun prop(name: String): OpenUIProp? = props.firstOrNull { it.name == name }

    /**
     * The typed handle of [child] (one of this component) as its parent [parent] reads it: a generated
     * `<Name>Component`, which `child.component(IconComponent)` returns. For generated code.
     */
    @OpenUIInternalApi
    public open fun handleOf(parent: OpenUIComponentContext, child: OpenUIChild): Any? = null

    final override fun toString(): String = "OpenUIComponentDefinition($name)"

    internal companion object {
        /** A library component this renderer does not implement: drawn as nothing, recorded as unsupported. */
        fun placeholder(name: String): OpenUIComponentDefinition =
            OpenUIComponentDefinition(name, "", emptyList(), content = {}).also { it.isPlaceholder = true }
    }
}

/**
 * A component whose children read as the typed handle [H]: the companion object of a generated
 * `<Name>Component` (`IconComponent`), passed to [OpenUIChild.component] to read a child as that handle.
 */
public interface OpenUITypedComponent<H : Any> {
    /** The handle class, `<Name>Component`. For generated code. */
    @OpenUIInternalApi
    public val handleClass: Class<H>
}
