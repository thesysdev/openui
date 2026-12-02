package dev.openui.compose

import androidx.compose.foundation.clickable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics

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
