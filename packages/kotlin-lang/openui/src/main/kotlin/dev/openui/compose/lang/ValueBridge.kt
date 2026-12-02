// Public conveniences over the parser's value model (lang PropValue.kt). Construction and JSON
// already live on the parser types: OpenUIValue.of(String | Double | Boolean), OpenUIValue.NULL,
// OpenUIValue.fromJson(json), OpenUIObject.of("k" to v), OpenUIArray(list), value.toJson(),
// value.toJsString(), stringOrNull(), numberOrNull(), boolOrNull(), isNull.
package dev.openui.compose

import dev.openui.lang.PropArray
import dev.openui.lang.PropObject
import dev.openui.lang.PropValue

/** A number from an Int. */
public fun PropValue.Companion.of(i: Int): OpenUIValue = PropValue.of(i.toDouble())

/** An own property of an object value; null for a missing key or a value that is not an object. */
public operator fun OpenUIValue.get(key: String): OpenUIValue? = (this as? PropObject)?.get(key)

/** An array item; null out of range or for a value that is not an array. */
public operator fun OpenUIValue.get(index: Int): OpenUIValue? = (this as? PropArray)?.getOrNull(index)

/**
 * The state of one message (react-lang useOpenUIState's store snapshot): `$name` keys hold binding
 * values, other keys hold form state (`{form: {field: {value}}}`) or page-level fields
 * (`{field: {value}}`). [toJson] persists it; `rememberOpenUIState(saved)` restores a stored message.
 */
public class OpenUIState(public val value: OpenUIObject) {
    /** The keys in store order. */
    public val keys: List<String> get() = value.keys

    /** An own entry. */
    public operator fun get(key: String): OpenUIValue? = value[key]

    public fun toJson(): String = value.toJson()

    override fun equals(other: Any?): Boolean = other is OpenUIState && other.value == value
    override fun hashCode(): Int = value.hashCode()
    override fun toString(): String = value.toString()

    public companion object {
        /** An empty state. */
        public val EMPTY: OpenUIState = OpenUIState(PropObject.EMPTY)

        /**
         * From stored JSON (Swift `OpenUIState(json:)`). Throws [OpenUIException] (`parse-failed`) on invalid
         * JSON and on JSON that is not an object.
         */
        public fun fromJson(json: String): OpenUIState = OpenUIState(
            PropValue.fromJson(json) as? PropObject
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
public fun PropValue.Companion.from(value: Any?): OpenUIValue = fromKotlin(value, 0)

private fun fromKotlin(value: Any?, depth: Int): OpenUIValue {
    require(depth <= OpenUILimits.NESTING_LIMIT) { "value nested deeper than ${OpenUILimits.NESTING_LIMIT} levels" }
    return when (value) {
        null -> PropValue.NULL
        is PropValue -> value
        is String -> PropValue.of(value)
        is Boolean -> PropValue.of(value)
        is Number -> PropValue.of(value.toDouble())
        is Char -> PropValue.of(value.toString())
        is Enum<*> -> PropValue.of(value.name)
        is Map<*, *> -> PropObject.of(*value.entries.map { (k, v) ->
            require(k is String) { "map keys must be strings, got ${k?.let { it::class.simpleName }}" }
            k to fromKotlin(v, depth + 1)
        }.toTypedArray())
        is Array<*> -> PropArray(value.map { fromKotlin(it, depth + 1) })
        is Iterable<*> -> PropArray(value.map { fromKotlin(it, depth + 1) })
        else -> throw IllegalArgumentException("cannot convert ${value::class.qualifiedName} to an OpenUI value (use a Map, List, String, Number, Boolean or null)")
    }
}
