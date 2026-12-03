package com.openui.ksp.fixtures

// Types compiled before the processor tests run: to the sources a test processes they are classes
// from another module (on the class path, without source).

/** A data class with a defaulted field. */
data class CompiledFlight(val code: String, val cabin: String = "economy")

/** An Int enum. */
enum class CompiledLevel(val value: Int) { Low(1), High(2) }
