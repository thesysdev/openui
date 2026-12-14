// Two-way values and form fields (README "Two-way values", "Form fields"): `count: OpenUIBinding<Int>`
// (prompt `$binding<number>`) and `val field = rememberOpenUIField(name, value, rules)` (react-lang
// useStateField + useFormValidation's registerField, lang-core resolveStateField).
package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.SnapshotMutationPolicy
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.openui.compose.runtime.Fields
import com.openui.compose.runtime.Node
import com.openui.lang.OpenUIValue

/**
 * A two-way value (react-lang `reactive()`, prompt `$binding<T>`): what a typed component takes as
 * `count: OpenUIBinding<Int>` (required) or `value: OpenUIBinding<String?>` (optional: the value type
 * is nullable). Read and
 * write [value]; every read is snapshot state, so a view reading it reruns when it changes.
 *
 * - The model passed a variable (`$passengers`): [value] reads and writes that variable. While the
 *   variable is still undefined (streaming), [value] is the type's empty value: null for a nullable
 *   `T`, else `""`, `0`, `false`, an enum's first entry, an empty list or map, or `OpenUIValue.NULL`.
 * - The model passed a literal, or left the prop out: [value] reads and writes the message's state
 *   under the prop's name (react-lang `useStateField(prop, literal)`, as react-ui Modal keeps `open`):
 *   inside a Form in the form's entry, else at page level. The literal is the value until a write; a
 *   write is saved with the state (`OpenUIStateSnapshot`, onStateUpdate) and restored with it. Like react,
 *   two components in the same form (or both outside one) with a prop of the same name share it.
 *
 * Writes are user edits; they land also while the message streams. A form field passes its binding to
 * [rememberOpenUIField], which keeps a literal or missing value in the form under the field's name.
 * Two bindings are equal when they read the same value the same way, so a component taking one can skip.
 */
@Stable
public class OpenUIBinding<T> internal constructor(internal val source: Source<T>) {
    internal sealed interface Source<T> {
        fun get(): T
        fun set(v: T)
        fun clear()
    }

    /**
     * A binding prop [prop] of a component in a message: the variable [target] when the model passed
     * one, else the value stored under [prop] (react-lang getFieldValue), else [literal] (NULL when
     * the model passed nothing).
     */
    internal class Stored<T>(
        val session: OpenUISession,
        val node: Node,
        val prop: String,
        val target: LangBinding?,
        val literal: OpenUIValue,
        val empty: T,
        val decode: (OpenUIValue) -> T?,
        val encode: (T) -> OpenUIValue,
    ) : Source<T> {
        /** The value as stored, NULL when there is none. */
        fun raw(): OpenUIValue {
            if (target != null) return session.store.read(target.target, null) ?: OpenUIValue.NULL
            return Fields.readNamed(session.store, node.formName, prop, null, literal)
        }

        override fun get(): T = read(raw())

        /** [v] as a `T`: the type's empty value when it is absent or not a `T`. */
        fun read(v: OpenUIValue): T = if (v.isNull) empty else decode(v) ?: empty

        override fun set(v: T) {
            if (!session.isActive) return
            val encoded = encode(v)
            if (target != null) session.writeBinding(target, encoded) else session.writeNamedField(node.formName, prop, encoded)
        }

        override fun clear() {
            if (!session.isActive) return
            if (target != null) session.writeBinding(target, OpenUIValue.NULL) else session.writeNamedField(node.formName, prop, OpenUIValue.NULL)
        }

        // The codecs follow from the node's component and the prop, so they are not compared.
        override fun equals(other: Any?): Boolean = other is Stored<*> && other.session === session && other.node === node &&
            other.prop == prop && other.target == target && other.literal == literal
        override fun hashCode(): Int = (System.identityHashCode(node) * 31 + prop.hashCode()) * 31 + literal.hashCode()
    }

    /** Outside an OpenUI message (a preview, a test): local state. */
    internal class Local<T>(private val state: MutableState<T>) : Source<T> {
        private val initial = state.value
        override fun get(): T = state.value
        override fun set(v: T) { state.value = v }
        override fun clear() { state.value = initial }
    }

    /** The current value; a write is a user edit (it lands also while the message streams, as in react-lang). */
    public var value: T
        get() = source.get()
        set(v) = source.set(v)

    /**
     * Sets the value to null, as react-lang's `setValue(null)`: the `$variable` (or, for a literal, the
     * value stored under the prop's name) holds null, which onStateUpdate reports and a `required` rule
     * fails; a literal binding then reads its literal again. A preview binding goes back to its initial value.
     */
    public fun clear(): Unit = source.clear()

    override fun equals(other: Any?): Boolean = other is OpenUIBinding<*> && other.source == source
    override fun hashCode(): Int = source.hashCode()
    override fun toString(): String = "OpenUIBinding($value)"

    public companion object {
        /**
         * A binding holding [initial] in local state, for a `@Preview` or a test of a component that
         * takes one: `PassengerCount(count = OpenUIBinding.preview(2))`.
         */
        public fun <T> preview(initial: T): OpenUIBinding<T> = OpenUIBinding(Local(mutableStateOf(initial)))
    }
}

/**
 * A form field's value and state ([rememberOpenUIField]): read and write [value] (or delegate to it,
 * `var seat by field`); [enabled] is false while the message streams (writes land also then: disable the control);
 * [error] is the validation error to show, or null. Call [focusChanged] from the control's focus
 * events: focus clears the error, blur (after a focus) validates (react-ui Input). Every property is snapshot state.
 */
@Stable
public interface OpenUIField<T> : MutableState<T> {
    /** False while the message streams: disable the control (writes land also while streaming). */
    public val enabled: Boolean

    /** The validation error to show; null when none (and outside a form). */
    public val error: String?

    /**
     * The control's focus changed ([focused] true: it has focus): focus clears the error, losing it
     * validates the value. A repeated state is ignored, so the "not focused" Compose sends when the
     * control appears does not validate.
     */
    public fun focusChanged(focused: Boolean)

    /**
     * Validates the current value now (react-ui's choice controls: `validateField` after each pick,
     * where a text field validates on blur). Shows the error, or clears it when the value passes;
     * nothing outside a form or without active rules.
     */
    public fun validate()
}

/**
 * A form field (react-lang `useStateField(name, value)` + `useFormValidation().registerField`):
 * `val field = rememberOpenUIField(name, value, rules)` in a component that takes `name: String`,
 * `rules: OpenUIRules? = null` and `value: OpenUIBinding<T?>` (prompt `value?: $binding<...>`; a
 * non-null `T` makes the value required).
 *
 * Read and write the value only through the returned field (`field.value`), never through the
 * [value] parameter: [value] is the raw input, as react's `props.value` next to
 * `useStateField(props.name, props.value)`; the field is the resolved value below.
 *
 * The value (lang-core resolveStateField): when the model passed `$var` as [value], that variable;
 * otherwise the value stored under [name] in the enclosing form (an [OpenUIForm] or a Form
 * component; outside a form, in the message's state under [name], so it is saved and restored), with
 * [value]'s literal as the initial value.
 *
 * Validation: once the message has finished streaming, a field inside a form with active [rules]
 * registers with the form while it is shown and unregisters when it leaves (react-ui Input), so the
 * form's submit validates it; a field that is not shown is not validated. Validation reads the raw
 * value (stored, else the literal, else nothing: `{required: true}` fails on an untouched field of
 * any type, as in react). A write clears the field's error (react-ui Input). [OpenUIField.focusChanged]
 * clears the error on focus and validates on blur, a blur only after a focus: pass every focus
 * event (`Modifier.onFocusChanged { field.focusChanged(it.isFocused) }`), including the first "not
 * focused" one Compose sends when the control appears. Several fields in one component: call this
 * once per name / value pair.
 *
 * Without a value prop, call the overload without [value]: `rememberOpenUIField(name, rules = rules)`.
 *
 * [default] is react-ui's `useHydrateDefaultFieldValue`: while the message streams the field reads
 * [default] when nothing is stored; once it has finished, [default] is stored once if nothing is
 * stored yet (not a user edit: nothing is reported), and from then on the field reads only what is
 * stored (a cleared selection stays cleared). A field whose value is a `$variable` is not hydrated.
 *
 * A binding made with [OpenUIBinding.preview] (a `@Preview` or a test) keeps the value in local state. `T` is a binding
 * type: String, Boolean, Int, Long, Float, Double, an enum, a list, a map or `OpenUIValue`, nullable
 * for an optional value.
 */
@Composable
public fun <T> rememberOpenUIField(name: String, value: OpenUIBinding<T>, rules: OpenUIRules? = null, default: T? = null): OpenUIField<T> {
    val field = rememberFieldOf(name, value, rules)
    if (default == null && field is StoredField<T>) {
        // A literal starting value shown in a form field is stored once the message has finished, so a
        // submit sends what the field shows (react-lang 1.3 sends nothing for it; differs on purpose).
        val enabled = field.enabled
        LaunchedEffect(field, enabled) {
            val s = field.source
            val form = field.form
            if (enabled && s.target == null && !s.literal.isNull && form != null) s.session.writeNamedDefault(form.name, name, s.literal)
        }
    }
    if (default == null || field !is StoredField<T>) return field
    val hydrating = remember(field) { HydratingField(field) }
    hydrating.default = default
    val enabled = field.enabled
    LaunchedEffect(hydrating, enabled) {
        if (enabled && !hydrating.hydrated) {
            val d = hydrating.default
            if (d != null && field.source.target == null) field.source.session.writeNamedDefault(field.form?.name, name, field.source.encode(d))
            hydrating.hydrated = true
        }
    }
    return hydrating
}

/**
 * A form field without a value prop (react-lang `useStateField(name)`; react-ui Chips, OptionCards,
 * EditableTable): the field's value is only what is stored under [name], as an [OpenUIValue]
 * (`OpenUIValue.NULL` while nothing is stored). [rules] and [default] are as in the overload with a
 * value. Outside an OpenUI message the value is kept in local state, starting at [default].
 */
@Composable
public fun rememberOpenUIField(name: String, rules: OpenUIRules? = null, default: OpenUIValue? = null): OpenUIField<OpenUIValue> {
    val owner = LocalOpenUIOwner.current
    val binding: OpenUIBinding<OpenUIValue> = if (owner == null) {
        remember { OpenUIBinding.preview(default ?: OpenUIValue.NULL) }
    } else remember(owner, name) {
        OpenUIBinding(OpenUIBinding.Stored(owner.session, owner.node, name, null, OpenUIValue.NULL, OpenUIValue.NULL, { it }, { it }))
    }
    return rememberOpenUIField(name, binding, rules, default)
}

/** A field with a hydrated default ([rememberOpenUIField] with `default`). */
private class HydratingField<T>(private val inner: StoredField<T>) : OpenUIField<T> {
    var default: T? by mutableStateOf(null)
    var hydrated: Boolean by mutableStateOf(false)

    override var value: T
        get() {
            val d = default
            return if (!hydrated && d != null && inner.stored().isNull) d else inner.value
        }
        set(v) { inner.value = v }
    override val enabled: Boolean get() = inner.enabled
    override val error: String? get() = inner.error
    override fun focusChanged(focused: Boolean) = inner.focusChanged(focused)
    override fun validate() = inner.validate()
    override fun component1(): T = value
    override fun component2(): (T) -> Unit = { value = it }
}

/** [rememberOpenUIField] with a binding. */
@Composable
private fun <T> rememberFieldOf(name: String, value: OpenUIBinding<T>, rules: OpenUIRules?): OpenUIField<T> {
    val source = value.source
    if (source !is OpenUIBinding.Stored<T>) {
        // A preview or a test: the binding itself, always enabled, never an error.
        return remember(value) { LocalField(value) }
    }
    // The form the field is drawn in: an OpenUIForm around this call, or the one around the component.
    val form = LocalOpenUIForm.current
    val field = remember(source.node, name) { StoredField(source, name) }
    field.source = source
    field.rules = rules
    field.form = form
    val session = source.session
    val rulesValue = OpenUIRules.valueOf(rules)
    val streaming = session.streamingSignal.value
    val formScope = form?.key?.takeIf { !streaming && hasActiveRules(rulesValue) }
    DisposableEffect(formScope, name, rulesValue) {
        if (formScope == null) return@DisposableEffect onDispose {}
        val registration = com.openui.compose.runtime.Forms.Registration(formScope, name, rulesValue) { field.stored() }
        session.forms.register(registration)
        onDispose { session.forms.unregister(registration) }
    }
    return field
}

/** A field outside an OpenUI message: the binding's value, enabled, no error. */
private class LocalField<T>(private val binding: OpenUIBinding<T>) : OpenUIField<T> {
    override var value: T
        get() = binding.value
        set(v) { binding.value = v }
    override val enabled: Boolean get() = true
    override val error: String? get() = null
    override fun focusChanged(focused: Boolean) {}
    override fun validate() {}
    override fun component1(): T = value
    override fun component2(): (T) -> Unit = { value = it }
}

/** A binding rebuilt on recomposition is the same source when it reads the same value: no write, no invalidation. */
private fun <T> sameSource(): SnapshotMutationPolicy<OpenUIBinding.Stored<T>> = object : SnapshotMutationPolicy<OpenUIBinding.Stored<T>> {
    override fun equivalent(a: OpenUIBinding.Stored<T>, b: OpenUIBinding.Stored<T>): Boolean =
        a === b || (a.session === b.session && a.node === b.node && a.prop == b.prop && a.target == b.target && a.literal == b.literal)
}

/** A field in a message: lang-core resolveStateField over the binding [source] and the field [name]. */
private class StoredField<T>(source: OpenUIBinding.Stored<T>, private val name: String) : OpenUIField<T> {
    // Snapshot state, written during composition: a composable that received this field (skipped while
    // the field instance is the same) reads them through `value` and so sees a new literal or variable.
    var source: OpenUIBinding.Stored<T> by mutableStateOf(source, sameSource())
    var rules: OpenUIRules? by mutableStateOf(null)

    /** The form the field is drawn in; null outside a form (the value is kept at page level). */
    var form: com.openui.compose.runtime.FormRef? by mutableStateOf(null)

    private val session: OpenUISession get() = source.session

    /** The raw value: the variable's when the model passed `$var`, else the one stored under [name], else the literal. */
    fun stored(): OpenUIValue {
        val s = source
        if (s.target != null) return s.raw()
        return Fields.readNamed(session.store, form?.name, name, null, s.literal)
    }

    override var value: T
        get() = source.read(stored())
        set(v) {
            val s = source
            if (!session.isActive) return
            val encoded = s.encode(v)
            session.transaction {
                if (s.target != null) session.writeBinding(s.target, encoded)
                else session.writeNamedField(form?.name, name, encoded)
                // An edit clears the field's error (react-ui Input: clearFieldError on change); blur and submit validate.
                if (hasActiveRules(OpenUIRules.valueOf(rules))) session.forms.clear(form?.key, name)
            }
        }

    override val enabled: Boolean get() = !session.streamingSignal.value

    override val error: String? get() = session.forms.error(form?.key, name, null)

    /** Whether the control has focus, as last reported: Compose reports "not focused" when a control appears, which is no blur. */
    private var focused = false

    override fun focusChanged(focused: Boolean) {
        if (focused == this.focused) return
        this.focused = focused
        val scope = form?.key ?: return
        if (focused) { session.forms.clear(scope, name); return }
        val r = OpenUIRules.valueOf(rules)
        if (hasActiveRules(r)) session.forms.validateRules(scope, name, stored(), r)
    }

    override fun validate() {
        val scope = form?.key ?: return
        val r = OpenUIRules.valueOf(rules)
        if (hasActiveRules(r)) session.forms.validateRules(scope, name, stored(), r)
    }

    override fun component1(): T = value
    override fun component2(): (T) -> Unit = { value = it }
}
