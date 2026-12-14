// The state snapshot (Compose-facing). The value helpers live on the parser types (lang OpenUIValue.kt):
// OpenUIValue.of(String | Double | Int | Boolean), OpenUIValue.from(kotlinValue), OpenUIValue.NULL,
// OpenUIValue.fromJson(json), OpenUIObject.of("k" to v), OpenUIArray(list), value["key"], value[0],
// value.toJson(), value.toJsString(), stringOrNull(), numberOrNull(), boolOrNull(), isNull.
package com.openui.compose

import androidx.compose.runtime.Immutable
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIException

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
