package com.openui.intelligentui.functions

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIError
import com.openui.compose.OpenUILibrary
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.lang.EvaluationContext
import com.openui.lang.Library
import com.openui.lang.Store
import java.time.Clock
import java.time.Instant
import java.time.ZoneId

/** The component every replayed call is the value of. */
@OpenUIName("Probe")
@OpenUIComponent
@Composable
internal fun ReplayProbe(modifier: Modifier = Modifier, value: OpenUIValue? = null) = Unit

/** One evaluation of a program: the probe's value, the evaluation errors and the parse errors. */
internal class ReplayResult(val value: OpenUIValue, val errors: List<OpenUIError>, val parseErrors: List<OpenUIError>)

/**
 * Programs evaluated headlessly with the library's functions, as `OpenUIView` evaluates them: the
 * runtime's public parser (`com.openui.lang.Library`, the library's own spec and the generated
 * functions' implementations), without composing a view for each of thousands of calls.
 */
internal object Replay {
    private val library = OpenUILibrary(root = ReplayProbeComponent, components = listOf(ReplayProbeComponent), functions = intelligentUIFunctions)
    private val lang = Library.fromJson(library.specJson, intelligentUIFunctions.associate { it.name to it.implementation })

    fun evaluate(source: String): ReplayResult {
        val parsed = lang.parse(source)
        val store = Store().apply { initialize(parsed.stateDeclarations, OpenUIObject.Empty) }
        val errors = ArrayList<OpenUIError>()
        val root = parsed.evaluateRoot(EvaluationContext(state = store.snapshot, reportError = { errors += it }))
        return ReplayResult(root?.props?.get("value") ?: OpenUIValue.NULL, errors, parsed.meta.errors)
    }

    /** The value of `root = Probe(<call>)`. */
    fun value(call: String): OpenUIValue = evaluate("root = Probe($call)").value

    /** An environment with the clock fixed at [millis] in [zone] and draws from [random]. */
    fun environment(millis: Long = 0, zone: String = "UTC", random: () -> Double = { 0.5 }): FunctionEnvironment =
        FunctionEnvironment(Clock.fixed(Instant.ofEpochMilli(millis), ZoneId.of(zone)), random)

    /** The recording's form of a value: tags for what JSON cannot carry (-0, NaN, ±Infinity, a lone surrogate). */
    fun tagged(value: OpenUIValue): OpenUIValue {
        value.numberOrNull()?.let { n ->
            val tag = when {
                n.isNaN() -> "NaN"
                n == Double.POSITIVE_INFINITY -> "Infinity"
                n == Double.NEGATIVE_INFINITY -> "-Infinity"
                n == 0.0 && n.isSignMinus() -> "-0"
                else -> return value
            }
            return OpenUIObject.of("\$num" to OpenUIValue.of(tag))
        }
        value.stringOrNull()?.let { s ->
            if (!hasLoneSurrogate(s)) return value
            return OpenUIObject.of("\$utf16" to OpenUIArray(s.map { OpenUIValue.of(it.code.toDouble()) }))
        }
        return when (value) {
            is OpenUIArray -> OpenUIArray(value.items.map(::tagged))
            is OpenUIObject -> OpenUIObject(value.keys.map { it to tagged(value[it] ?: OpenUIValue.NULL) })
            else -> value
        }
    }

    private fun hasLoneSurrogate(s: String): Boolean {
        var i = 0
        while (i < s.length) {
            val c = s[i]
            if (Character.isHighSurrogate(c) && i + 1 < s.length && Character.isLowSurrogate(s[i + 1])) i += 2
            else if (Character.isSurrogate(c)) return true
            else i++
        }
        return false
    }

    /** An error as the recording writes it (evaluation errors carry `source`, parse errors `path`). */
    fun recorded(error: OpenUIError, parse: Boolean): OpenUIValue = tagged(
        OpenUIObject(
            buildList {
                if (!parse) add("source" to OpenUIValue.of(error.source.wire))
                add("code" to OpenUIValue.of(error.code.wire))
                error.component?.let { add("component" to OpenUIValue.of(it)) }
                if (parse) error.path?.let { add("path" to OpenUIValue.of(it)) }
                error.statementId?.let { add("statementId" to OpenUIValue.of(it)) }
                add("message" to OpenUIValue.of(error.message))
                error.hint?.let { add("hint" to OpenUIValue.of(it)) }
            },
        ),
    )

    /** JSON with every object's keys sorted, so equal values print the same. */
    fun canonical(v: OpenUIValue): String = when (v) {
        is OpenUIObject -> v.keys.sorted().joinToString(",", "{", "}") { OpenUIValue.of(it).toJson() + ":" + canonical(v[it] ?: OpenUIValue.NULL) }
        is OpenUIArray -> v.items.joinToString(",", "[", "]") { canonical(it) }
        else -> v.toJson()
    }
}

/** The recorded draws of one call, handed out in order (NaN once they run out). */
internal class RecordedDraws {
    private var remaining = ArrayDeque<Double>()
    private var extra = false

    fun reset(values: List<Double>) {
        remaining = ArrayDeque(values)
        extra = false
    }

    fun next(): Double = remaining.removeFirstOrNull() ?: Double.NaN.also { extra = true }

    val exhaustedExactly: Boolean get() = remaining.isEmpty() && !extra
}
