// The runtime types a typed component's signature may name: OpenUIChild (one child of any type),
// OpenUIChildren (children of any type) and OpenUIRules (a form field's rules).
package com.openui.compose

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import com.openui.compose.view.NodeHost
import com.openui.compose.view.shown
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIInternalApi

/**
 * One item of a children slot, drawn by the component that holds it ([OpenUIComponentContext.childrenOf]):
 * a child component, or a string or number drawn as body text. Equal when they show the same item and
 * both have a [component] handle or neither has (a child that draws nothing has none).
 */
@Immutable
public class OpenUIChild internal constructor(
    internal val entry: OpenUISlotItem,
    private val text: String?,
    private val previewType: String? = null,
    private val previewContent: (@Composable () -> Unit)? = null,
    /** The child as its component's generated handle (`IconComponent`); read through [component]. */
    internal val handle: Any? = null,
    /** A nested array item of an `any[]` prop: its components and strings, drawn in place. */
    private val nested: List<OpenUIChild>? = null,
) {
    /**
     * The item as written when it is not a component (react-lang hands an `any[]` prop over as
     * written): a string, number or boolean, null, a plain object, or a nested array. Null for a
     * component and a preview child.
     */
    public val value: OpenUIValue? get() = if (previewContent != null || entry !is OpenUISlotItem.Scalar) null else entry.value

    /**
     * The child as [definition]'s generated handle (its props as fields), so a component taking children
     * of any type can tell them apart: `child.component(IconComponent)?.name` (Swift
     * `child.component(Icon.self)`). Null for another component, a string or number item, and a preview child.
     */
    public fun <H : Any> component(definition: OpenUITypedComponent<H>): H? {
        val c = definition.handleClass
        return if (c.isInstance(handle)) c.cast(handle) else null
    }

    /** The child component's name; null for a string or number item. */
    public val typeName: String? get() = previewType ?: (entry as? OpenUISlotItem.Child)?.typeName

    /** A key that stays the same while this item is the same component instance ([OpenUIChildren] draws each under it). */
    internal val key: Any get() = previewContent ?: (entry as? OpenUISlotItem.Child)?.node?.id ?: (-entry.index - 1L)

    /** Draws the item: the child component with its own view and state, or the text. */
    @Composable
    public fun Content(modifier: Modifier = Modifier) {
        val e = entry
        if (modifier == Modifier) Draw(e) else Box(modifier) { Draw(e) }
    }

    @Composable
    private fun Draw(e: OpenUISlotItem) {
        previewContent?.let { it(); return }
        // A nested array draws its items flat; null and a plain object draw nothing (react-lang renderNode).
        nested?.let { for (c in it) key(c.key) { c.Content() }; return }
        when (e) {
            is OpenUISlotItem.Child -> key(e.node.id) { NodeHost(e.node) }
            is OpenUISlotItem.Scalar -> if (text != null) BasicText(shown(text), style = LocalOpenUITextStyle.current)
        }
    }

    override fun equals(other: Any?): Boolean =
        other is OpenUIChild && other.entry == entry && other.text == text && other.previewType == previewType && other.previewContent === previewContent &&
            other.nested == nested && (other.handle == null) == (handle == null)
    override fun hashCode(): Int = entry.hashCode() * 31 + (text?.hashCode() ?: 0) + System.identityHashCode(previewContent)
    override fun toString(): String = "OpenUIChild(${typeName ?: text ?: value?.toJson()})"

    internal fun withComponent(c: Any?): OpenUIChild = if (c == null) this else OpenUIChild(entry, text, previewType, previewContent, c, nested)


    public companion object {
        /** An `any[]` item that is not drawn as text: null, a plain object, or a nested array ([items] drawn in place). */
        internal fun raw(value: OpenUIValue, index: Int, items: List<OpenUIChild>? = null): OpenUIChild =
            OpenUIChild(OpenUISlotItem.Scalar(value, index), null, nested = items)

        /**
         * A child of component [typeName] that draws [content], for previews and tests of a component
         * that takes components. The generated `<Name>Component` classes wrap it: `CardComponent.preview { Card("Title") }`.
         */
        public fun preview(typeName: String, content: @Composable () -> Unit): OpenUIChild =
            OpenUIChild(OpenUISlotItem.Scalar(OpenUIValue.NULL, -1), null, typeName, content)
    }
}

/**
 * The children of a component prop of any component type (react-ui Stack's `children`, prompt
 * `any[]`): `children: OpenUIChildren`. Draw them all with `children()`, or one by one as a list
 * (`children.size`, `children[i].Content()`). Strings and numbers among them draw as body text.
 * Equal when they hold equal items, so a composable taking them can skip.
 */
@Immutable
public class OpenUIChildren internal constructor(private val items: List<OpenUIChild>) : List<OpenUIChild> by items {
    /** Draws every child in order, each with its own view and state. */
    @Composable
    public operator fun invoke() {
        for (child in items) key(child.key) { child.Content() }
    }

    override fun equals(other: Any?): Boolean = other is OpenUIChildren && other.items == items
    override fun hashCode(): Int = items.hashCode()
    override fun toString(): String = "OpenUIChildren(${items.size})"

    public companion object {
        /** No children. */
        public val Empty: OpenUIChildren = OpenUIChildren(emptyList())

        /** Children that draw [content], for a `@Preview` or a test: `OpenUIChildren.preview({ Text("a") }, { Text("b") })`. */
        public fun preview(vararg content: @Composable () -> Unit): OpenUIChildren =
            OpenUIChildren(content.map { OpenUIChild.preview("", it) })
    }
}

/**
 * A form field's validation rules (react-ui `rules`: `{required, email, url, numeric, min, max,
 * minLength, maxLength, pattern}`), the type of a `rules: OpenUIRules? = null` parameter. The
 * runtime validates with them; a component reads them to show a required mark.
 */
@Immutable
public class OpenUIRules(
    public val required: Boolean? = null,
    public val email: Boolean? = null,
    public val url: Boolean? = null,
    public val numeric: Boolean? = null,
    public val min: Double? = null,
    public val max: Double? = null,
    public val minLength: Double? = null,
    public val maxLength: Double? = null,
    public val pattern: String? = null,
) {
    /** The rules' names in the order the model wrote them (read by [of]): validation checks them in that order, as react-ui. */
    private var order: List<String>? = null

    override fun equals(other: Any?): Boolean = other is OpenUIRules && other.required == required && other.email == email &&
        other.url == url && other.numeric == numeric && other.min == min && other.max == max &&
        other.minLength == minLength && other.maxLength == maxLength && other.pattern == pattern && other.order == order
    override fun hashCode(): Int = listOf(required, email, url, numeric, min, max, minLength, maxLength, pattern).hashCode()

    public companion object {
        /** The schema of a `rules` prop. For generated code. */
        @OpenUIInternalApi
        public val type: OpenUIPropType = OpenUIPropType.ObjectOf(listOf(
            OpenUIProp.bool("required"), OpenUIProp.bool("email"), OpenUIProp.bool("url"), OpenUIProp.bool("numeric"),
            OpenUIProp.number("min"), OpenUIProp.number("max"), OpenUIProp.number("minLength"), OpenUIProp.number("maxLength"),
            OpenUIProp.string("pattern"),
        ))

        /** The rules as the object value the runtime validates with. */
        internal fun valueOf(rules: OpenUIRules?): OpenUIValue {
            if (rules == null) return OpenUIValue.NULL
            val entries = ArrayList<Pair<String, OpenUIValue>>()
            rules.required?.let { entries.add("required" to OpenUIValue.of(it)) }
            rules.email?.let { entries.add("email" to OpenUIValue.of(it)) }
            rules.url?.let { entries.add("url" to OpenUIValue.of(it)) }
            rules.numeric?.let { entries.add("numeric" to OpenUIValue.of(it)) }
            rules.min?.let { entries.add("min" to OpenUIValue.of(it)) }
            rules.max?.let { entries.add("max" to OpenUIValue.of(it)) }
            rules.minLength?.let { entries.add("minLength" to OpenUIValue.of(it)) }
            rules.maxLength?.let { entries.add("maxLength" to OpenUIValue.of(it)) }
            rules.pattern?.let { entries.add("pattern" to OpenUIValue.of(it)) }
            // As written (`{minLength: 5, email: true}` reports the length first); the others after.
            rules.order?.let { o -> entries.sortBy { e -> o.indexOf(e.first).let { if (it < 0) Int.MAX_VALUE else it } } }
            return OpenUIObject.of(*entries.toTypedArray())
        }

        /** The rules in an object value; null when [value] is not an object. */
        public fun of(value: OpenUIValue): OpenUIRules? {
            val o = value as? OpenUIObject ?: return null
            fun b(k: String) = o[k]?.boolOrNull()
            fun n(k: String) = o[k]?.numberOrNull()?.takeIf { it.isFinite() }
            return OpenUIRules(b("required"), b("email"), b("url"), b("numeric"), n("min"), n("max"), n("minLength"), n("maxLength"), o["pattern"]?.stringOrNull())
                .also { it.order = o.keys.toList() }
        }
    }
}

/**
 * The component children of one slot (a prop, or an object prop's field by dotted path) in the order
 * the runtime found them: every component value inside the slot's arrays, depth first. What the code
 * openui-ksp generates reads lists and unions of components with: each component value it meets takes
 * the next child. [prop] names the slot in a report of a child of another type. Not for app code.
 */
@OpenUIInternalApi
public class OpenUIChildCursor(children: List<OpenUIChild>, private val prop: String = "") {
    private val items = children.filter { it.typeName != null }
    private var position = 0

    /** The next component child; null when there is none left. */
    public fun next(): OpenUIChild? = items.getOrNull(position)?.also { position++ }

    /** [child] is none of the slot's components: reported ([OpenUIComponentContext.wrongChild]); null. */
    public fun wrong(ctx: OpenUIComponentContext, child: OpenUIChild): Nothing? = ctx.wrongChild(prop, child)

    /** Passes over the component children of [value] that are not read (components inside its arrays, depth first). */
    public fun skip(value: OpenUIValue) { skip(value, 0) }

    /**
     * Reads each of [items] with [read] into [out], the items of a nested array in place (react-lang
     * renderDeep: `[list]` with `list` an @Each is its items), [OpenUILimits.NESTING_LIMIT] levels deep.
     */
    public fun <T> readFlattened(items: List<OpenUIValue>, out: MutableList<T>, read: (OpenUIValue) -> T?) {
        fun add(x: OpenUIValue, depth: Int) {
            if (x is OpenUIArray && depth < OpenUILimits.NESTING_LIMIT) for (y in x.items) add(y, depth + 1)
            else read(x)?.let { out.add(it) }
        }
        for (x in items) add(x, 0)
    }

    /**
     * Whether every item of [value] is a component (nested arrays in place, null items skipped): a union's
     * list-of-components case fits it, and an array holding a string or number is another case's.
     */
    public fun holdsOnlyComponents(value: OpenUIArray): Boolean {
        fun fits(x: OpenUIValue, depth: Int): Boolean = when {
            x is OpenUIElement || x.isNull -> true
            x is OpenUIArray -> depth < OpenUILimits.NESTING_LIMIT && x.items.all { fits(it, depth + 1) }
            else -> false
        }
        return value.items.all { fits(it, 0) }
    }

    private fun skip(value: OpenUIValue, depth: Int) {
        // The runtime walks no deeper than this either.
        if (depth > OpenUILimits.NESTING_LIMIT) return
        when (value) {
            is OpenUIElement -> position++
            is OpenUIArray -> for (x in value.items) skip(x, depth + 1)
            else -> Unit
        }
    }
}
