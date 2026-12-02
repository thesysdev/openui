package dev.openui.compose

/**
 * The type of one component prop: the Kotlin form of react-lang's zod prop schemas
 * (react-lang/src/library.ts defineComponent `props`). It generates the prop's JSON schema and
 * its prompt signature (react-lang library.toSpec / prompt).
 */
@OpenUIInternalApi
public sealed interface OpenUIPropType {
    /** `string`. */
    public data object Text : OpenUIPropType

    /** `number`. */
    public data object Number : OpenUIPropType

    /** `boolean`. */
    public data object Bool : OpenUIPropType

    /** `any`: any value, including components. */
    public data object AnyValue : OpenUIPropType

    /** An action plan (`ActionExpression`). */
    public data object Action : OpenUIPropType

    /** One of the listed strings. */
    public data class Choice(val values: List<String>) : OpenUIPropType

    /** One of the named components. */
    public data class Component(val names: List<String>) : OpenUIPropType

    /** An array of [item]. */
    public data class ArrayOf(val item: OpenUIPropType) : OpenUIPropType

    /** A plain object with these fields. */
    public data class ObjectOf(val fields: List<OpenUIProp>) : OpenUIPropType

    /** Any of [types]. */
    public data class Union(val types: List<OpenUIPropType>) : OpenUIPropType

    /**
     * An object with any string keys and values of type [value] (zod `z.record(z.string(), value)`):
     * schema `{"type": "object", "propertyNames": {"type": "string"}, "additionalProperties": <value>}`,
     * signature `Record<string, V>`. For example CheckBoxGroup's `Record<string, boolean>` value.
     */
    public data class Record(val value: OpenUIPropType) : OpenUIPropType

    /**
     * One of the listed integers (an Int enum; zod `z.union([z.literal(1), z.literal(2)])`): schema
     * `{"anyOf": [{"type": "number", "const": 1}, ...]}`, signature `1 | 2`.
     */
    public data class IntChoice(val values: List<Int>) : OpenUIPropType

    /**
     * [type] printed by [name] (lang-core `tagSchemaId(schema, name)`, `@OpenUIName` on a type): the
     * signature shows `name` (`(name)[]` for a union's array), the schema is `{"$ref": "#/$defs/name"}`
     * with [type]'s schema in `$defs` under that name.
     */
    public data class Named(val name: String, val type: OpenUIPropType) : OpenUIPropType

    /**
     * [type] or null (zod `type.nullable()`): schema `{"anyOf": [<type>, {"type": "null"}]}`, signature
     * [type]'s (lang-core unwraps nullable), and a prop of this type prints optional (`x?: T`), also
     * when the schema requires it (lang-core isOptionalType). The items of `List<Double?>`.
     */
    public data class Nullable(val type: OpenUIPropType) : OpenUIPropType

    /**
     * Exactly [value]: a string, number, boolean or null (zod `z.literal(value)`). Schema
     * `{"type": "string", "const": "percent"}` (`{"type": "null", "const": null}` for null), signature
     * `"percent"` (`null`, `240`). A `data object` case of a union.
     */
    public data class Literal(val value: OpenUIValue) : OpenUIPropType
}

/**
 * One positional prop of a component, in schema order (react-lang defineComponent: one entry of
 * the zod object). [bindable] marks a `$binding<T>` prop (two-way, react-lang `reactive()`).
 * [description] is zod `.describe(text)`: the prop schema's `"description"`, for the model (keep it
 * short: it is part of the prompt budget). Empty for none.
 *
 * A prop with a [default] reads its default when the model leaves it out (the context's
 * accessors return it), on every component.
 */
@OpenUIInternalApi
public class OpenUIProp internal constructor(
    public val name: String,
    public val type: OpenUIPropType,
    public val required: Boolean,
    public val default: OpenUIValue?,
    public val bindable: Boolean,
    public val description: String,
) {
    override fun toString(): String = "OpenUIProp($name)"

    public companion object {
        /** A prop of [type] (what openui-ksp generates). */
        public fun of(
            name: String,
            type: OpenUIPropType,
            required: Boolean = false,
            default: OpenUIValue? = null,
            bindable: Boolean = false,
            description: String = "",
        ): OpenUIProp = OpenUIProp(name, type, required, default, bindable, description)

        internal fun string(name: String, required: Boolean = false, default: String? = null, bindable: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Text, required, default?.let { OpenUIValue.of(it) }, bindable, description = description)

        internal fun number(name: String, required: Boolean = false, default: Double? = null, bindable: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Number, required, default?.let { OpenUIValue.of(it) }, bindable, description = description)

        internal fun bool(name: String, required: Boolean = false, default: Boolean? = null, bindable: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Bool, required, default?.let { OpenUIValue.of(it) }, bindable, description = description)

        internal fun choice(name: String, values: List<String>, required: Boolean = false, default: String? = null, bindable: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Choice(values), required, default?.let { OpenUIValue.of(it) }, bindable, description = description)

        /** An action plan (`ActionExpression`), always optional. */
        internal fun action(name: String, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Action, description = description)

        /** One component of the named types. */
        internal fun component(name: String, of: List<String>, required: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Component(of), required, description = description)

        /** An array of components of the named types, or of anything when [of] is null. */
        internal fun children(name: String, of: List<String>? = null, required: Boolean = false, default: OpenUIValue? = null, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.ArrayOf(if (of == null) OpenUIPropType.AnyValue else OpenUIPropType.Component(of)), required, default, description = description)

        internal fun array(name: String, of: OpenUIPropType, required: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.ArrayOf(of), required, description = description)

        /** An object with string keys and [of] values ([OpenUIPropType.Record]), e.g. `Record<string, boolean>`. */
        internal fun record(name: String, of: OpenUIPropType, required: Boolean = false, bindable: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Record(of), required, bindable = bindable, description = description)

        internal fun objectOf(name: String, fields: List<OpenUIProp>, required: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.ObjectOf(fields), required, description = description)

        internal fun union(name: String, types: List<OpenUIPropType>, required: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.Union(types), required, description = description)

        /** Any value (`any`), including components. */
        internal fun any(name: String, required: Boolean = false, description: String = ""): OpenUIProp =
            of(name, OpenUIPropType.AnyValue, required, description = description)
    }
}

