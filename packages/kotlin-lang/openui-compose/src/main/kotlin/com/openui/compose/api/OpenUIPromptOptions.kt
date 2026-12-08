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
 * val AppPromptOptions = OpenUIPromptOptions.IntelligentUI.copy(
 *     additionalRules = OpenUIPromptOptions.IntelligentUI.additionalRules + "Never make up orders.",
 * )
 * ```
 *
 * The backend reads `const { promptOptions, ...library } = spec` and passes both to lang-core's
 * `generateSystemPrompt`.
 */
public data class OpenUIPromptOptions(
    /** Replaces the prompt's opening line. */
    val preamble: String? = null,
    /** Rules appended to the prompt's own. */
    val additionalRules: List<String> = emptyList(),
    /** Example programs. */
    val examples: List<String> = emptyList(),
    /** Example programs that call tools (`Query`, `Mutation`). */
    val toolExamples: List<String> = emptyList(),
    /** Teach `$variables`, `@Set` and `@Reset` (lang-core's default: on when tool calls are). */
    val bindings: Boolean? = null,
    /** Teach `Query()`, `Mutation()` and `@Run` (lang-core's default: on when the spec has tools). */
    val toolCalls: Boolean? = null,
    /** List the built-in functions (lang-core's default: on with bindings or tool calls). */
    val builtinFunctions: Boolean? = null,
    /** Teach answers that edit the previous program. */
    val editMode: Boolean? = null,
    /** Teach answers that mix text and code fences. */
    val inlineMode: Boolean? = null,
) {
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

    /** For a library's own options: `OpenUIPromptOptions.IntelligentUI`. */
    public companion object
}

/** The spec file's text: the library's spec, then [promptOptions] when given, and a newline. */
internal fun specFile(library: OpenUILibrary, promptOptions: OpenUIPromptOptions?): String {
    if (promptOptions == null) return library.specJson + "\n"
    val spec = library.built.spec
    return OpenUIObject(spec.keys.map { it to spec[it]!! } + ("promptOptions" to promptOptions.toValue())).toJson() + "\n"
}
