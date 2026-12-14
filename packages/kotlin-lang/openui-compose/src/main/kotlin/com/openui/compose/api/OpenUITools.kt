// Typed tools (README "Tools"): the `<Name>Tool` values openui-ksp generates for `@OpenUITool` classes
// and their handlers (`openUITools { on(SearchFlightsTool) { ... } }`).
package com.openui.compose

import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIInternalApi

/**
 * A tool a library declares (lang-core `ToolSpec`): [name], [description], its arguments [params]
 * (the JSON schema `inputSchema`; an argument with a default or a nullable type is optional) and its
 * result type [returns] (`outputSchema`; null for a tool without a result). [A] is the `@OpenUITool`
 * class (the arguments), [R] its `OpenUITool.Returns<R>` (the result). openui-ksp generates one per
 * `@OpenUITool` class, `<Name>Tool`: `@OpenUITool data class SearchFlights(...)` gives
 * `SearchFlightsTool`, which a library lists (`tools = listOf(SearchFlightsTool)`) and the app answers
 * (`openUITools { on(SearchFlightsTool) { ... } }`).
 */
public class OpenUIToolDefinition<A : Any, R> @OpenUIInternalApi constructor(
    public val name: String,
    public val description: String,
    @property:OpenUIInternalApi public val params: List<OpenUIProp>,
    @property:OpenUIInternalApi public val returns: OpenUIPropType?,
    /** The generated value's name (`SearchFlightsTool`), for messages. */
    public val valueName: String,
    /** The arguments the model wrote as an [A]; null when they do not fit. */
    private val decode: (OpenUIObject) -> A?,
    /** A handler's result as a value. */
    private val encode: (R) -> OpenUIValue,
) {
    internal fun decodeArguments(arguments: OpenUIValue): A? = decode(arguments as? OpenUIObject ?: OpenUIObject.Empty)

    internal fun encodeResult(result: R): OpenUIValue = encode(result)

    override fun toString(): String = "OpenUIToolDefinition($name)"
}

/**
 * The tools `Query(...)` and `Mutation(...)` call, answered in the app:
 *
 * ```kotlin
 * val tools = openUITools {
 *     on(SearchFlightsTool) { args -> api.flights(args.from, args.to, args.date) }   // generated for an @OpenUITool class
 *     tool("ping") { args -> mapOf("ok" to true) }                                    // by name: OpenUIValue in, a plain value out
 * }
 * OpenUIView(source, isStreaming, library, tools = tools)
 * ```
 *
 * A call of a name nothing answers is reported as `tool-not-found` (with the answered names as the
 * hint); an exception a handler throws is a `tool-error` with the handler's own message appended
 * (OpenUI never adds the arguments or results). Handlers run on the main
 * thread; suspend for I/O. For an MCP server or another source of tools, implement
 * [OpenUIToolProvider] instead.
 */
public fun openUITools(build: OpenUIToolsBuilder.() -> Unit): OpenUITools = OpenUITools(OpenUIToolsBuilder().apply(build).tools)

/** Registers tool handlers for [openUITools]. A later handler for the same tool replaces the earlier one. */
public class OpenUIToolsBuilder internal constructor() {
    internal val tools: LinkedHashMap<String, suspend (OpenUIValue) -> OpenUIValue> = LinkedHashMap()

    /**
     * Answers [tool] (a generated `<Name>Tool`): [handler] gets the arguments the model wrote as an [A]
     * and returns the tool's result type [R] (a handler returning another type does not compile).
     * Arguments that do not fit [A] are a `tool-error`.
     */
    public fun <A : Any, R> on(tool: OpenUIToolDefinition<A, R>, handler: suspend (A) -> R) {
        tools[tool.name] = { args ->
            val decoded = tool.decodeArguments(args) ?: throw IllegalArgumentException("Arguments do not fit ${tool.name}")
            tool.encodeResult(handler(decoded))
        }
    }

    /**
     * A tool by name, for a prototype: [run] gets the arguments as an [OpenUIValue]
     * (`args["city"]?.stringOrNull()`) and returns a Kotlin value: null, String, Boolean, a Number, a
     * Map with string keys, a List, or an OpenUIValue ([OpenUIValue.from]).
     */
    public fun tool(name: String, run: suspend (arguments: OpenUIValue) -> Any?) {
        tools[name] = { args -> OpenUIValue.from(run(args)) }
    }
}
