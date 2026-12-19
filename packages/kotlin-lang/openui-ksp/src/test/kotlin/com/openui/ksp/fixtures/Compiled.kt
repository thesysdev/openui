package com.openui.ksp.fixtures

// Types compiled before the processor tests run: to the sources a test processes they are classes
// from another module (on the class path, without source).

/** A data class with a defaulted field. */
data class CompiledFlight(val code: String, val cabin: String = "economy")

/** An Int enum. */
enum class CompiledLevel(val value: Int) { Low(1), High(2) }

/** Prompt options of another module: a top-level `val`, a lazy one, one in an object, and ones that cannot be exported. */
val CompiledPromptOptions = com.openui.compose.OpenUIPromptOptions(additionalRules = listOf("Compiled."))

val CompiledLazyPromptOptions: com.openui.compose.OpenUIPromptOptions by lazy { CompiledPromptOptions }

object CompiledPrompts {
    val Orders = com.openui.compose.OpenUIPromptOptions(editMode = true)
}

class CompiledHolder { companion object { val Options = com.openui.compose.OpenUIPromptOptions() } }

internal val CompiledInternalPromptOptions = com.openui.compose.OpenUIPromptOptions()

@JvmField val CompiledFieldPromptOptions = com.openui.compose.OpenUIPromptOptions()
