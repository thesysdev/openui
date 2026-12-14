package com.openui.compose

import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import com.openui.lang.OpenUIValue

// The runtime ships no authoring API besides the typed one (openui-ksp). Its own tests define small
// components directly on the internal representation generated code targets
// (OpenUIComponentDefinition + OpenUIComponentContext); these helpers read props the way a generated
// reader does.

/** A string prop; null when absent or not a string. */
internal fun OpenUIComponentContext.string(prop: String): String? = value(prop).stringOrNull()

/** A prop as displayed text (JavaScript `String(x)`); null for null or absent. */
internal fun OpenUIComponentContext.text(prop: String): String? = value(prop).takeUnless { it.isNull }?.let(::textOf)

/** A boolean prop; null otherwise. */
internal fun OpenUIComponentContext.bool(prop: String): Boolean? = value(prop).boolOrNull()

/** JavaScript truthiness of a prop. */
internal fun OpenUIComponentContext.isTruthy(prop: String): Boolean = value(prop).isTruthy

/** A component definition, as openui-ksp generates one. */
internal fun testComponent(
    name: String,
    description: String = "",
    props: List<OpenUIProp>,
    content: @Composable (OpenUIComponentContext) -> Unit,
): OpenUIComponentDefinition = OpenUIComponentDefinition(name, description, props, content = content)

/** A model (drawn by its parent), as openui-ksp generates one. */
internal fun testModel(name: String, description: String = "", props: List<OpenUIProp>): OpenUIComponentDefinition =
    OpenUIComponentDefinition(name, description, props, model = true, content = {})

/** Draws a slot prop in place: child components, and strings as body text. */
@Composable
internal fun OpenUIComponentContext.Children(prop: String) {
    for (c in childrenOf(prop)) key(c.key) { c.Content() }
}

/** A pressable with [OpenUISemantics.PressLabel] [label]. */
internal fun Modifier.testPress(label: String, enabled: Boolean = true, onClick: () -> Unit): Modifier =
    this.clickable(enabled = enabled, role = Role.Button, onClick = onClick).semantics { this[OpenUISemantics.PressLabel] = label }

// Prop factories for these test components (generated code uses OpenUIProp.of).

internal fun OpenUIProp.Companion.choice(name: String, values: List<String>, required: Boolean = false, default: String? = null, bindable: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.Choice(values), required, default?.let { OpenUIValue.of(it) }, bindable, description = description)

/** An action plan (`ActionExpression`), always optional. */
internal fun OpenUIProp.Companion.action(name: String, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.Action, description = description)

/** One component of the named types. */
internal fun OpenUIProp.Companion.component(name: String, of: List<String>, required: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.Component(of), required, description = description)

/** An array of components of the named types, or of anything when [of] is null. */
internal fun OpenUIProp.Companion.children(name: String, of: List<String>? = null, required: Boolean = false, default: OpenUIValue? = null, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.ArrayOf(if (of == null) OpenUIPropType.AnyValue else OpenUIPropType.Component(of)), required, default, description = description)

internal fun OpenUIProp.Companion.array(name: String, of: OpenUIPropType, required: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.ArrayOf(of), required, description = description)

/** An object with string keys and [of] values ([OpenUIPropType.Record]), e.g. `Record<string, boolean>`. */
internal fun OpenUIProp.Companion.record(name: String, of: OpenUIPropType, required: Boolean = false, bindable: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.Record(of), required, bindable = bindable, description = description)

internal fun OpenUIProp.Companion.objectOf(name: String, fields: List<OpenUIProp>, required: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.ObjectOf(fields), required, description = description)

/** Any value (`any`), including components. */
internal fun OpenUIProp.Companion.any(name: String, required: Boolean = false, description: String = ""): OpenUIProp =
    of(name, OpenUIPropType.AnyValue, required, description = description)
