// Public conveniences over the parser's value model (lang OpenUIValue.kt). Construction and JSON
// already live on the parser types: OpenUIValue.of(String | Double | Boolean), OpenUIValue.NULL,
// OpenUIValue.fromJson(json), OpenUIObject.of("k" to v), OpenUIArray(list), value.toJson(),
// value.toJsString(), stringOrNull(), numberOrNull(), boolOrNull(), isNull.
package com.openui.compose

import androidx.compose.runtime.Immutable
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIException

/** A number from an Int. */
public fun OpenUIValue.Companion.of(i: Int): OpenUIValue = OpenUIValue.of(i.toDouble())

/** An own property of an object value; null for a missing key or a value that is not an object. */
public operator fun OpenUIValue.get(key: String): OpenUIValue? = (this as? OpenUIObject)?.get(key)

/** An array item; null out of range or for a value that is not an array. */
public operator fun OpenUIValue.get(index: Int): OpenUIValue? = (this as? OpenUIArray)?.getOrNull(index)

/**
 * The state of one message at one moment ([OpenUIState.snapshot], `onStateUpdate`): `$name` keys hold
 * binding values, other keys hold form state (`{form: {field: {value}}}`) or page-level fields
 * (`{field: {value}}`). [toJson] persists it; `rememberOpenUIState(saved)` restores a stored message.
 */
@Immutable
public class OpenUIStateSnapshot(public val value: OpenUIObject) {
    /** The keys in store order. */
    public val keys: List<String> get() = value.keys

    /** An own entry. */
    public operator fun get(key: String): OpenUIValue? = value[key]

    public fun toJson(): String = value.toJson()

    override fun equals(other: Any?): Boolean = other is OpenUIStateSnapshot && other.value == value
    override fun hashCode(): Int = value.hashCode()
    override fun toString(): String = value.toString()

    public companion object {
        /** An empty state. */
        public val Empty: OpenUIStateSnapshot = OpenUIStateSnapshot(OpenUIObject.Empty)

        /**
         * From stored JSON. Throws [OpenUIException] (`parse-failed`) on invalid
         * JSON and on JSON that is not an object.
         */
        public fun fromJson(json: String): OpenUIStateSnapshot = OpenUIStateSnapshot(
            OpenUIValue.fromJson(json) as? OpenUIObject
                ?: throw OpenUIException(OpenUIError(ErrorSource.Runtime, ErrorCode.ParseFailed, "The state JSON must be an object")),
        )
    }
}

/**
 * A Kotlin value as an OpenUI value: null, String, Boolean, any Number, Map (string keys, in
 * iteration order), List/Array/Iterable, or an OpenUIValue as is. Anything else throws
 * IllegalArgumentException naming its class. Tool results of `openUITools { tool(name) { ... } }`
 * go through this.
 */
public fun OpenUIValue.Companion.from(value: Any?): OpenUIValue = fromKotlin(value, 0)

private fun fromKotlin(value: Any?, depth: Int): OpenUIValue {
    require(depth <= OpenUILimits.NESTING_LIMIT) { "value nested deeper than ${OpenUILimits.NESTING_LIMIT} levels" }
    return when (value) {
        null -> OpenUIValue.NULL
        is OpenUIValue -> value
        is String -> OpenUIValue.of(value)
        is Boolean -> OpenUIValue.of(value)
        is Number -> OpenUIValue.of(value.toDouble())
        is Char -> OpenUIValue.of(value.toString())
        is Enum<*> -> OpenUIValue.of(value.name)
        is Map<*, *> -> OpenUIObject.of(*value.entries.map { (k, v) ->
            require(k is String) { "map keys must be strings, got ${k?.let { it::class.simpleName }}" }
            k to fromKotlin(v, depth + 1)
        }.toTypedArray())
        is Array<*> -> OpenUIArray(value.map { fromKotlin(it, depth + 1) })
        is Iterable<*> -> OpenUIArray(value.map { fromKotlin(it, depth + 1) })
        else -> throw IllegalArgumentException("cannot convert ${value::class.qualifiedName} to an OpenUI value (use a Map, List, String, Number, Boolean or null)")
    }
}
