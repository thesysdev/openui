package dev.openui.compose


/** Library construction failed; the message names the component and the prop. */
public class OpenUILibraryException(message: String) : Exception(message)

/** What a library knows about one component. */
public class OpenUIComponentInfo internal constructor(
    public val name: String,
    /** Positional props in schema order (the order the model writes them). */
    public val props: List<String>,
)

/**
 * The component library every message renders with (react-lang createLibrary, library.extend,
 * toSpec). Build it once and share it: the schema work happens here, never per message.
 *
 * `:openui` is the runtime only and ships no components. A component library may add its default
 * library to [Companion] as an extension property (`OpenUILibrary.Standard`).
 *
 * A library of your own typed components:
 *
 * ```kotlin
 * val AppLibrary = OpenUILibrary(
 *     root = TripCardComponent,
 *     components = listOf(TripCardComponent, FlightCardComponent, SeatPickerComponent),
 *     componentGroups = listOf(OpenUIGroup("Travel", listOf(TripCardComponent, FlightCardComponent))),
 *     functions = listOf(FormatPriceFunction),
 *     actions = listOf(CopyToClipboardAction),
 *     tools = listOf(SearchFlightsTool),
 * )
 * ```
 *
 * or `baseLibrary.extend(components = ..., ...)` with the same parameters. Lists are
 * explicit and their order is the prompt's order. The system prompt is built on your backend from
 * [specJson] (lang-core `generateSystemPrompt`, or the openui CLI).
 *
 * Library mistakes throw at creation: a name used twice, or taken by a component, function, action or
 * built-in (`@Count`, `@OpenUrl`, `Query`...); a group naming a component the library does not have; a
 * tool listed twice.
 *
 * @throws OpenUILibraryException naming the component, prop, action or tool that does not match.
 */
public class OpenUILibrary internal constructor(
    components: List<OpenUIComponentDefinition>,
    public val root: String = components.firstOrNull()?.name ?: "",
    functions: List<OpenUIFunctionDefinition> = emptyList(),
    componentGroups: List<OpenUIComponentGroup> = emptyList(),
    actions: List<OpenUIActionDefinition<*>> = emptyList(),
    tools: List<OpenUIToolDefinition<*, *>> = emptyList(),
) {
    /**
     * A library of typed components: [root] (one of [components]), [components], [componentGroups],
     * [functions] (generated `<Name>Function` values), [actions] (generated `<Name>Action` values) and
     * [tools] (generated `<Name>Tool` values), each in prompt order.
     */
    public constructor(
        root: OpenUIComponentDefinition,
        components: List<OpenUIComponentDefinition>,
        componentGroups: List<OpenUIGroup> = emptyList(),
        functions: List<OpenUIFunctionDefinition> = emptyList(),
        actions: List<OpenUIActionDefinition<*>> = emptyList(),
        tools: List<OpenUIToolDefinition<*, *>> = emptyList(),
    ) : this(components, root.name, functions, groupsOf(components, componentGroups), actions, tools)

    /**
     * A library of everything one module declares (its generated `<Module>OpenUI` object: components and
     * models, functions, actions and tools, in source order), with [root] (one of its components) and
     * [componentGroups]: `OpenUILibrary(AppOpenUI, root = TripCardComponent)`.
     */
    public constructor(
        module: OpenUIModule,
        root: OpenUIComponentDefinition,
        componentGroups: List<OpenUIGroup> = emptyList(),
    ) : this(root, module.components, componentGroups, module.functions, module.actions, module.tools)

    private val registered: List<OpenUIComponentDefinition> = components.toList()
    private val functionList: List<OpenUIFunctionDefinition> = functions.toList()
    private val actionList: List<OpenUIActionDefinition<*>> = actions.toList()
    private val toolList: List<OpenUIToolDefinition<*, *>> = tools.toList()
    private val groups: List<OpenUIComponentGroup> = componentGroups.toList()

    internal val built: BuiltSpec
    internal val definitions: Map<String, OpenUIComponentDefinition>

    /** The custom actions by name, for typed handlers. */
    internal val actionDefinitions: Map<String, OpenUIActionDefinition<*>> = actionList.associateBy { it.name }

    /** The tools this library declares, in order (the spec's `tools`). */
    public val tools: List<OpenUIToolDefinition<*, *>> get() = toolList

    init {
        val seen = HashSet<String>()
        for (c in registered) if (!seen.add(c.name)) throw OpenUILibraryException("Component \"${c.name}\" is registered twice")
        // react-lang createLibrary `claim`: one namespace for components, functions and actions, built-ins reserved.
        for ((kind, name) in functionList.map { "Function" to it.name } + actionList.map { "Action" to it.name }) {
            if (name in BUILTIN_CALL_NAMES || !seen.add(name))
                throw OpenUILibraryException("$kind \"$name\" collides with a built-in, component, function, or action of the same name. Rename it.")
        }
        val toolNames = HashSet<String>()
        for (t in toolList) if (!toolNames.add(t.name)) throw OpenUILibraryException("Tool \"${t.name}\" is listed twice: list `${t.valueName}` once")
        if (registered.none { it.name == root })
            throw OpenUILibraryException("Root component \"$root\" is not registered")
        val names = registered.mapTo(HashSet()) { it.name }
        for (g in groups) for (c in g.components)
            if (c !in names) throw OpenUILibraryException("Component group \"${g.name}\" names \"$c\", which the library does not register")
        built = buildSpec(registered, root, groups, functionList, actionList, toolList)
        definitions = registered.associateBy { it.name }
    }

    /** Every component name in schema order. */
    public val componentNames: List<String> get() = built.lang.componentNames

    /** What the library knows about [name], or null. */
    public fun component(name: String): OpenUIComponentInfo? {
        val def = definitions[name] ?: return null
        return OpenUIComponentInfo(def.name, built.propNames[name] ?: emptyList())
    }

    /**
     * The LibrarySpec JSON for the model and server (react-lang library.toSpec()), plus the library's
     * `tools` (lang-core `ToolSpec`s) when it declares any: pass them to `generateSystemPrompt` as
     * `promptOptions.tools`.
     */
    public val specJson: String get() = built.spec.toJson()

    /**
     * This library plus [components], [componentGroups], [functions], [actions] and [tools]
     * (react-lang `library.extend`), each after this library's own. The root stays this library's root.
     * A group with the name of an existing one adds its components and notes to that group.
     *
     * @throws OpenUILibraryException when a component, function, action or tool has the name of one
     *   this library already has (react-lang `add`), or as the constructor does.
     */
    public fun extend(
        components: List<OpenUIComponentDefinition> = emptyList(),
        componentGroups: List<OpenUIGroup> = emptyList(),
        functions: List<OpenUIFunctionDefinition> = emptyList(),
        actions: List<OpenUIActionDefinition<*>> = emptyList(),
        tools: List<OpenUIToolDefinition<*, *>> = emptyList(),
    ): OpenUILibrary {
        val existing = registered.mapTo(HashSet()) { it.name }
        for (c in components) if (c.name in existing)
            throw OpenUILibraryException("Component \"${c.name}\" is already in the library; extend adds components, it does not replace them. Rename yours.")
        val all = registered + components
        val merged = ArrayList(groups)
        for (g in groupsOf(all, componentGroups)) {
            val i = merged.indexOfFirst { it.name == g.name }
            if (i < 0) { merged.add(g); continue }
            val old = merged[i]
            merged[i] = OpenUIComponentGroup(old.name, old.components + g.components.filter { it !in old.components }, old.notes + g.notes)
        }
        for (t in tools) if (toolList.any { it.name == t.name }) throw OpenUILibraryException("Tool \"${t.name}\" is already in the library; do not list `${t.valueName}` again")
        return OpenUILibrary(all, root, functionList + functions, merged, actionList + actions, toolList + tools)
    }

    /**
     * This library plus everything [modules] declare (their generated `<Module>OpenUI` objects), in
     * order, and [componentGroups]: `baseLibrary.extend(AppOpenUI)`,
     * `extend(FlightsOpenUI, HotelsOpenUI)`. Throws as [extend] with lists does.
     */
    public fun extend(vararg modules: OpenUIModule, componentGroups: List<OpenUIGroup> = emptyList()): OpenUILibrary = extend(
        components = modules.flatMap { it.components }, componentGroups = componentGroups, functions = modules.flatMap { it.functions },
        actions = modules.flatMap { it.actions }, tools = modules.flatMap { it.tools },
    )

    /**
     * Where component libraries add their default libraries, as companion extensions (the runtime
     * ships none), e.g. `OpenUILibrary.Standard`.
     */
    public companion object

}

/** Typed groups as [OpenUIComponentGroup]s, in order; throws when a group names a component [registered] lacks. */
private fun groupsOf(registered: List<OpenUIComponentDefinition>, groups: List<OpenUIGroup>): List<OpenUIComponentGroup> {
    val names = registered.mapTo(HashSet()) { it.name }
    for (g in groups) for (c in g.components)
        if (c.name !in names) throw OpenUILibraryException("Component group \"${g.name}\" names \"${c.name}\", which the library does not register")
    return groups.map { g -> OpenUIComponentGroup(g.name, g.components.map { it.name }.distinct(), g.notes) }
}

/**
 * A group of typed components in the prompt (react-lang `ComponentGroup`): its [name], [components]
 * (generated `<Name>Component` values) and prompt [notes].
 */
public class OpenUIGroup(
    public val name: String,
    public val components: List<OpenUIComponentDefinition>,
    public val notes: List<String> = emptyList(),
)

/**
 * Everything one module declares for OpenUI, as openui-ksp generates it: `object AppOpenUI :
 * OpenUIModule(...)`, named from the Gradle module (`:app` gives `AppOpenUI`; `openui { moduleName =
 * "Flights" }` gives `FlightsOpenUI`). [components] holds the components and models; every list is in
 * source order. Pass it to [OpenUILibrary] or [OpenUILibrary.extend].
 */
public abstract class OpenUIModule(
    public val components: List<OpenUIComponentDefinition>,
    public val functions: List<OpenUIFunctionDefinition> = emptyList(),
    public val actions: List<OpenUIActionDefinition<*>> = emptyList(),
    public val tools: List<OpenUIToolDefinition<*, *>> = emptyList(),
)

/** A group of components in the prompt by name (react-lang `ComponentGroup`). */
internal class OpenUIComponentGroup(val name: String, val components: List<String>, val notes: List<String> = emptyList())
