package com.openui.compose

import com.openui.lang.OpenUIValue

/**
 * Runs the tools `Query(...)` and `Mutation(...)` call (lang-core queryManager.ts ToolProvider).
 * Called on the main thread; suspend for I/O. Throw [OpenUIToolNotFoundException] for an unknown tool
 * (reported as `tool-not-found`); any other exception is reported as `tool-error`: `Query "<tool>"
 * failed: <its message>` (the program reads a mutation's error as that message, so keep secrets out
 * of it). Cancellation (the message was replaced or left the screen) is not an error.
 */
public fun interface OpenUIToolProvider {
    public suspend fun call(name: String, arguments: OpenUIValue): OpenUIValue
}

/** The provider has no tool called [name]; [available] is shown in the error's hint. */
public class OpenUIToolNotFoundException(public val name: String, public val available: List<String> = emptyList()) :
    Exception("Tool \"$name\" not found")

/**
 * A provider over a map of functions (react-lang Renderer's function-map form). Lookup is by exact
 * own key: `constructor` or `__proto__` are ordinary names. A `tool-not-found` hint lists the tools in
 * the order they were added (react-lang `Object.keys(map)`).
 */
public class OpenUITools(tools: Map<String, suspend (OpenUIValue) -> OpenUIValue>) : OpenUIToolProvider {
    private val tools: Map<String, suspend (OpenUIValue) -> OpenUIValue> = LinkedHashMap(tools)

    /** The tools this provider answers. */
    public val names: Set<String> get() = tools.keys

    override suspend fun call(name: String, arguments: OpenUIValue): OpenUIValue {
        val tool = tools[name] ?: throw OpenUIToolNotFoundException(name, tools.keys.toList())
        return tool(arguments)
    }
}
