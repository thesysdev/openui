package com.openui.intelligentui.functions

import java.time.Clock

/**
 * What the impure functions read: the clock and the viewer's time zone ([clock]: @Now, @Today, and
 * every date read from a timestamp or an ISO date-time), and a draw in [0, 1) as `Math.random()`
 * ([random]: @Random, @Pick, @Shuffle). Upstream formats in en-US whatever the device's locale, so
 * no locale is read.
 */
internal class FunctionEnvironment(
    val clock: Clock,
    val random: () -> Double,
) {
    internal companion object {
        // The environment `using` put in place on this thread, else null: the system's, read anew at each
        // call so a changed time zone applies at once. A thread-local, not a shared variable: the runtime
        // evaluates a program's calls on the thread that evaluates it, so a replacement reaches exactly
        // the calls made inside `using` and no other thread's (parallel tests stay apart).
        private val replacement = ThreadLocal<FunctionEnvironment?>()

        /** The environment a call reads, once per call. */
        fun current(): FunctionEnvironment = replacement.get() ?: FunctionEnvironment(Clock.systemDefaultZone(), Math::random)

        /**
         * Runs [block] with [environment] in place of the system's for the calls evaluated on this thread
         * meanwhile (tests, previews, a replay), then restores the previous one.
         */
        fun <T> using(environment: FunctionEnvironment, block: () -> T): T {
            val previous = replacement.get()
            replacement.set(environment)
            try {
                return block()
            } finally {
                replacement.set(previous)
            }
        }
    }
}
