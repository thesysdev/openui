package com.openui.compose

import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue

/**
 * The prompt options a library's spec carries for the backend: the rules, examples and flags the
 * system prompt adds to the library's components (react-lang `PromptOptions`). The tools are not
 * here: the spec lists the library's own.
 *
 * `openuiExportSpec` writes them next to the spec, as `openui generate --spec` does, when the
 * module names them (`openui { library = "AppLibrary"; promptOptions = "AppPromptOptions" }`):
 *
 * ```kotlin
 * val AppPromptOptions = OpenUIPromptOptions(additionalRules = listOf("Never make up orders."))
 * ```
 *
 * [with] starts from other options, such as a component library's:
 *
 * ```kotlin
 * val AppPromptOptions = IntelligentUIPromptOptions.with { additionalRules += "Never make up orders." }
 * ```
 *
 * The backend reads `const { promptOptions, ...library } = spec` and passes both to lang-core's
 * `generateSystemPrompt`.
 *
 * Not a data class: there is no `copy` or `componentN`, whose signatures would change with every field
 * added later (as react-lang's `PromptOptions` grows). Change options with [with] instead.
 *
 * To add a field without breaking code compiled against an earlier version: add the parameter last
 * with a default, add the `var` to [Builder], and keep the constructor as it was, defaults included,
 * as a `@Deprecated(level = DeprecationLevel.HIDDEN)` secondary constructor that calls the new one.
 * The JVM constructors compiled callers use (with and without defaults) then stay, and source calls
 * resolve to the new one. The API dump (`apiCheck`) fails when one is dropped.
 */
public class OpenUIPromptOptions(
    /** Replaces the prompt's opening line. */
    public val preamble: String? = null,
    /** Rules appended to the prompt's own. */
    public val additionalRules: List<String> = emptyList(),
    /** Example programs. */
    public val examples: List<String> = emptyList(),
    /** Example programs that call tools (`Query`, `Mutation`). */
    public val toolExamples: List<String> = emptyList(),
    /** Teach `$variables`, `@Set` and `@Reset` (lang-core's default: on when tool calls are). */
    public val bindings: Boolean? = null,
    /** Teach `Query()`, `Mutation()` and `@Run` (lang-core's default: on when the spec has tools). */
    public val toolCalls: Boolean? = null,
    /** List the built-in functions (lang-core's default: on with bindings or tool calls). */
    public val builtinFunctions: Boolean? = null,
    /** Teach answers that edit the previous program. */
    public val editMode: Boolean? = null,
    /** Teach answers that mix text and code fences. */
    public val inlineMode: Boolean? = null,
) {
    /**
     * These options with [change] applied:
     * `IntelligentUIPromptOptions.with { additionalRules += "Never make up orders."; editMode = true }`.
     */
    public fun with(change: Builder.() -> Unit): OpenUIPromptOptions = Builder(this).apply(change).build()

    /** The options [with] changes, starting from the ones it is called on. */
    public class Builder internal constructor(from: OpenUIPromptOptions) {
        /** Replaces the prompt's opening line. */
        public var preamble: String? = from.preamble
        /** Rules appended to the prompt's own. */
        public val additionalRules: MutableList<String> = from.additionalRules.toMutableList()
        /** Example programs. */
        public val examples: MutableList<String> = from.examples.toMutableList()
        /** Example programs that call tools (`Query`, `Mutation`). */
        public val toolExamples: MutableList<String> = from.toolExamples.toMutableList()
        /** Teach `$variables`, `@Set` and `@Reset` (null: lang-core's default). */
        public var bindings: Boolean? = from.bindings
        /** Teach `Query()`, `Mutation()` and `@Run` (null: lang-core's default). */
        public var toolCalls: Boolean? = from.toolCalls
        /** List the built-in functions (null: lang-core's default). */
        public var builtinFunctions: Boolean? = from.builtinFunctions
        /** Teach answers that edit the previous program. */
        public var editMode: Boolean? = from.editMode
        /** Teach answers that mix text and code fences. */
        public var inlineMode: Boolean? = from.inlineMode

        internal fun build(): OpenUIPromptOptions = OpenUIPromptOptions(
            preamble = preamble,
            additionalRules = additionalRules.toList(),
            examples = examples.toList(),
            toolExamples = toolExamples.toList(),
            bindings = bindings,
            toolCalls = toolCalls,
            builtinFunctions = builtinFunctions,
            editMode = editMode,
            inlineMode = inlineMode,
        )
    }

    /** The fields in one list, for [equals], [hashCode] and [toString]. */
    private fun fields(): List<Pair<String, Any?>> = listOf(
        "preamble" to preamble,
        "additionalRules" to additionalRules,
        "examples" to examples,
        "toolExamples" to toolExamples,
        "bindings" to bindings,
        "toolCalls" to toolCalls,
        "builtinFunctions" to builtinFunctions,
        "editMode" to editMode,
        "inlineMode" to inlineMode,
    )

    override fun equals(other: Any?): Boolean =
        this === other || (other is OpenUIPromptOptions && fields() == other.fields())

    override fun hashCode(): Int = fields().hashCode()

    override fun toString(): String =
        fields().joinToString(", ", "OpenUIPromptOptions(", ")") { (name, value) -> "$name=$value" }

    /** The JSON object the spec file holds under `promptOptions`, in lang-core's field order, without the options left unset. */
    internal fun toValue(): OpenUIObject {
        val fields = mutableListOf<Pair<String, OpenUIValue>>()
        fun flag(key: String, value: Boolean?) { if (value != null) fields += key to OpenUIValue.of(value) }
        fun strings(key: String, value: List<String>) {
            if (value.isNotEmpty()) fields += key to OpenUIArray(value.map { OpenUIValue.of(it) })
        }
        flag("editMode", editMode)
        flag("inlineMode", inlineMode)
        flag("toolCalls", toolCalls)
        flag("bindings", bindings)
        flag("builtinFunctions", builtinFunctions)
        if (preamble != null) fields += "preamble" to OpenUIValue.of(preamble)
        strings("examples", examples)
        strings("toolExamples", toolExamples)
        strings("additionalRules", additionalRules)
        return OpenUIObject(fields)
    }

}

/** The spec file's text: the library's spec, then [promptOptions] when given, and a newline. */
internal fun specFile(library: OpenUILibrary, promptOptions: OpenUIPromptOptions?): String {
    if (promptOptions == null) return library.specJson + "\n"
    val spec = library.built.spec
    return OpenUIObject(spec.keys.map { it to spec[it]!! } + ("promptOptions" to promptOptions.toValue())).toJson() + "\n"
}
