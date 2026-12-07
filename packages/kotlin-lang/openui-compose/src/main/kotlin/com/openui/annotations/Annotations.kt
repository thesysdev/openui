// The annotations openui-ksp reads (README "Components"). No name here is also a type in `com.openui.compose`
// or `com.openui.lang` (the definition class is `OpenUIComponentDefinition`, the plan value
// `OpenUIActionPlanValue`, a function implementation `OpenUIFunctionImpl`), so `import com.openui.annotations.*`
// sits beside the other two packages' imports. Parity notes: OpenUIComponent is react-lang defineComponent,
// OpenUIAction defineAction, OpenUIFunction defineFunction; OpenUIModel covers react-ui's data-only
// components (Series, TabItem, SelectItem); OpenUIName on a named type is lang-core tagSchemaId.
//
// Retention: the processor-only annotations are BINARY (kept in the class files, not visible to
// reflection), so the processor reads them from compiled dependencies too (a `<Name>Component` from
// another module).
package com.openui.annotations

/**
 * Makes a `@Composable` function an OpenUI component the model can write.
 *
 * The openui-ksp processor generates `<Name>Component`: the class another component takes to hold one drawn instance
 * (`item: CardComponent`, `items: List<CardComponent>`; `item()` draws it), whose companion object is
 * the component's definition, the value a library lists (`components = listOf(CardComponent)`).
 *
 * - Parameters in declaration order are the positional props; the KDoc summary is the description and
 *   `@param x text` describes prop `x`.
 * - Optional: nullable, or a constant default.
 * - `modifier: Modifier` is the only parameter that is not a prop; any other parameter OpenUI cannot
 *   fill is a build error that names the fix.
 * - `@OpenUIName("Text")` sets another component name ([OpenUIName]).
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIComponent

/**
 * Makes a data class an OpenUI model: named data the model writes like a component.
 *
 * The model writes it like a component (`Series("Revenue", [1, 2])`) and the component that takes it
 * reads it as the data class; it draws nothing itself. The constructor parameters are the props, in order, with the rules of a component's parameters
 * (children, components, other models and actions included); a two-way value (`OpenUIBinding`) is a
 * build error: a model is data its parent reads. The KDoc summary is the description. openui-ksp generates `<Name>Model`, the definition a library lists like a component
 * (`components = listOf(LineChartComponent, SeriesModel)`). `@OpenUIName("x")` sets another name.
 *
 * A plain data class (no annotation) is an inline object instead: `{src: string, alt?: string}`.
 */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIModel

/**
 * Makes a data class a custom action the model can write as a step.
 *
 * On a data class, or an `object` / `data object` for an action without params: the model writes
 * `@Name(params)` as a step. The class name is the action's
 * name and its constructor parameters are the params, in order. openui-ksp generates `<Name>Action`
 * (a `com.openui.compose.OpenUIActionDefinition`): `CopyToClipboard` gives `CopyToClipboardAction`,
 * the value a library lists (`actions = listOf(CopyToClipboardAction)`) and the app handles
 * (`OpenUIView(..., actions = remember { openUIActions { on(CopyToClipboardAction) { ... } } })`).
 */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIAction

/**
 * Makes a top-level function a library function the model can call in expressions.
 *
 * The model calls `@Name(args)` in expressions, `Name` being the function's name in PascalCase (`formatPrice` is `@FormatPrice`).
 * Parameters are the params, the return type the result. openui-ksp generates `<Name>Function` (a
 * `com.openui.compose.OpenUIFunctionDefinition`), the value a library lists.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIFunction

/**
 * Declares a tool the model calls with `Query(...)` and `Mutation(...)`.
 *
 * A data class whose constructor
 * parameters are the tool's arguments (an `object` / `data object` for a tool without arguments), and
 * whose [Returns] type is its result (`Returns<Unit>` for a tool without one):
 *
 * ```kotlin
 * /** Search flights between two airports. */
 * @OpenUITool data class SearchFlights(val from: String, val to: String, val date: String? = null) :
 *     OpenUITool.Returns<List<Flight>>
 * ```
 *
 * The tool's name is the class name in snake_case (`SearchFlights` is `search_flights`,
 * `GetURLPreview` is `get_url_preview`), or `@OpenUIName("x")`; its description is the KDoc summary. openui-ksp
 * generates `<Name>Tool` (a `com.openui.compose.OpenUIToolDefinition<SearchFlights, List<Flight>>`):
 * `SearchFlights` gives `SearchFlightsTool`, the value a library lists (`tools = listOf(SearchFlightsTool)`),
 * which puts it in the exported spec's `tools`, and the app answers
 * (`openUITools { on(SearchFlightsTool) { args -> ... } }`).
 */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUITool {
    /** The result type [R] of an `@OpenUITool` class (`Unit`: the tool returns nothing). */
    public interface Returns<R>
}

/**
 * Records a generated component class's component name; written by openui-ksp, not for app code.
 *
 * The processor reads it when a component class comes from another module.
 *
 * @property name the component's name in the spec (`@OpenUIName(...)`, else the function's name).
 */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIComponentName(val name: String)

/**
 * Sets the name the model sees for a component, model, action, tool, prop, enum value or named type.
 *
 * @property value the name, exactly as the model writes it.
 *
 * | On | What changes |
 * | --- | --- |
 * | a component function, a model, an action, a tool | its name (`@OpenUIName("Text") @OpenUIComponent fun OIUText`) |
 * | a parameter (prop, object field, param) | the prop's name (`@OpenUIName("in") val inside: String`; a keyword in backticks works too) |
 * | an enum entry | its value (`@OpenUIName("premium-economy") premiumEconomy`) |
 * | an enum, a sealed interface (a union), a data class (an inline object) | the type is printed by name, not inline, and its schema is `$defs/<value>`: `background?: Color`, `children: Node[]` |
 * | a typealias of `OpenUIRules` (`@OpenUIName("Rules") typealias Rules = OpenUIRules`) | `rules?: Rules`, its schema `$defs/Rules`; the parameter is still an `OpenUIRules` for `rememberOpenUIField` |
 *
 * A sealed interface with one case is that case's type, not a union:
 * `@OpenUIName("Color") sealed interface Color { @JvmInline value class V(val v: String) : Color }`
 * is a string named `Color`, and `@OpenUIName("Node") sealed interface Node {
 * @JvmInline value class Any(val v: OpenUIValue) : Node }` is any value named `Node`.
 *
 * Names are identifiers (a letter or `_`, then letters, digits, `_`), except an enum entry's value
 * and a tool's name (`get_weather`, also `.` and `-`); unique where they are used. Without it a
 * component, model or action is named after its declaration, a tool in snake_case, a prop after its
 * parameter, an enum value after its entry, and a type is printed inline.
 */
@Target(AnnotationTarget.FUNCTION, AnnotationTarget.CLASS, AnnotationTarget.VALUE_PARAMETER, AnnotationTarget.FIELD, AnnotationTarget.PROPERTY, AnnotationTarget.TYPEALIAS)
@Retention(AnnotationRetention.BINARY)
public annotation class OpenUIName(val value: String)

