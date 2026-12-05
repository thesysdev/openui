package com.openui.compose

import androidx.compose.runtime.Stable
import com.openui.compose.runtime.Node
import com.openui.compose.runtime.NodeContent
import com.openui.compose.runtime.NodeKind
import com.openui.compose.runtime.NodeRun
import com.openui.compose.runtime.ReadSet
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIActionPlanValue
import com.openui.lang.OpenUIInternalApi

/**
 * One item of a slot prop (a component or an array): a string, number or boolean, or a child component. What
 * [OpenUINodeInfo.slots] lists, for the harness. A component reads its children as [OpenUIChild] (Swift `OpenUIEntry`).
 */
@OpenUIInternalApi
public sealed interface OpenUISlotItem {
    /** The position of the prop's top-level item this item comes from. */
    public val index: Int

    /** A string, number or boolean inside an array prop (drawn as its JavaScript `String(x)`). */
    @OpenUIInternalApi
    public class Scalar(public val value: OpenUIValue, override val index: Int) : OpenUISlotItem {
        override fun equals(other: Any?): Boolean = other is Scalar && other.index == index && other.value == value
        override fun hashCode(): Int = value.hashCode() * 31 + index
        override fun toString(): String = "Scalar(${value.toJsString()})"
    }

    /** A child component. */
    @OpenUIInternalApi
    public class Child internal constructor(internal val node: Node, override val index: Int) : OpenUISlotItem {
        public val typeName: String get() = node.typeName

        /** The child as the render observer sees it. */
        public val info: OpenUINodeInfo get() = node.info

        override fun equals(other: Any?): Boolean = other is Child && other.node === node && other.index == index
        override fun hashCode(): Int = System.identityHashCode(node) * 31 + index
        override fun toString(): String = "Child(${node.typeName})"
    }
}

/**
 * What the code openui-ksp generates reads a component instance through (react-lang
 * ComponentRenderProps plus useIsStreaming and useTriggerAction): its evaluated props, its children
 * and its handlers. Not for app or library code: components take typed parameters. Every accessor is
 * total: a half-streamed prop of the wrong type reads as null, never throws.
 */
@Stable
@OpenUIInternalApi
public class OpenUIComponentContext internal constructor(
    internal val node: Node,
    internal val content: NodeContent,
    internal val session: OpenUISession,
    internal val reads: ReadSet,
    /** What this run of the component's entry declared (reports, no box); shared with its parts. */
    internal val run: NodeRun? = null,
) {
    /** A prop as reconciled; null when absent. */
    private fun raw(prop: String): OpenUIValue? = content.prop(prop)

    private val typeName: String get() = node.typeName

    /**
     * Whether the prop was written at all, including as an explicit `null` (react-ui `"id" in props`
     * versus `props.id === undefined`). [value] reads NULL for both.
     */
    public fun has(prop: String): Boolean {
        if (content.overrides?.containsKey(prop) == true) return true
        val el = node.element ?: content.element ?: return false
        val v = el.props[prop] ?: return false
        return !isUndefined(v)
    }

    /**
     * A prop as evaluated (a `$binding` reads its variable). When the model left the prop out (absent,
     * or JavaScript `undefined`), the prop's declared [OpenUIProp.default], else NULL; an explicit
     * `null` reads NULL. Slot props read the latest element, and a change inside one of the prop's
     * child components reruns this component too (react re-renders the parent with the child's new props).
     */
    public fun value(prop: String): OpenUIValue {
        val v = content.overrides?.get(prop) ?: (node.element ?: content.element)?.props?.get(prop)
            ?: return declaredDefault(prop)
        if (v is LangBinding) return session.store.read(v.target, reads) ?: OpenUIValue.NULL
        if (isUndefined(v)) return declaredDefault(prop)
        content.slot(prop)?.let { for (e in it) if (e is OpenUISlotItem.Child) { reads.add(e.node.contentState); e.node.contentState.value } }
        return v
    }

    /** lang-core's internal `undefined` (an absent value), which reads "undefined"; an explicit null reads "null". */
    private fun isUndefined(v: OpenUIValue): Boolean = v.isNull && v.toJsString() == "undefined"

    /** The declared default of [prop] (iOS parity: an absent prop reads its default), or NULL. */
    private fun declaredDefault(prop: String): OpenUIValue = node.definition.prop(prop)?.default ?: OpenUIValue.NULL

    /** Any value as displayed text: JavaScript `String(x)`, at most 65,536 characters. */
    internal fun textOf(value: OpenUIValue): String = value.toJsString(session.limits.textCharacters)

    /** A finite number prop; null otherwise. */
    public fun number(prop: String): Double? = value(prop).numberOrNull()?.takeIf { it.isFinite() }

    /** An action plan prop; null when absent. */
    internal fun action(prop: String): OpenUIActionPlanValue? = raw(prop) as? OpenUIActionPlanValue

    /**
     * The items of a slot prop as [OpenUIChild] values: child components, and strings and numbers as
     * body text. Equal items compare equal, so a composable taking the list can skip.
     */
    public fun childrenOf(prop: String): List<OpenUIChild> {
        val list = content.slot(prop) ?: return emptyList()
        val out = ArrayList<OpenUIChild>(list.size)
        for (e in list) out.add(OpenUIChild(e, if (e is OpenUISlotItem.Scalar) textOf(e.value) else null))
        return out
    }

    /**
     * The context of [child] (a child component or model of this one), for reading its props: what the
     * generated `<Name>Component.of` and `<Name>Model.of` read with. A change to the child reruns this
     * component. Null for a string or number item and for a placeholder.
     */
    @OpenUIInternalApi
    public fun contextOf(child: OpenUIChild): OpenUIComponentContext? {
        val e = child.entry as? OpenUISlotItem.Child ?: return null
        val n = e.node
        return when (n.kind) {
            NodeKind.Part -> partContext(n)
            NodeKind.Placeholder -> null
            NodeKind.View -> {
                reads.add(n.contentState)
                // Its own reports (rounding) are made when it draws, not here.
                OpenUIComponentContext(n, n.content, session, reads)
            }
        }
    }

    /**
     * A required prop has no value yet (lang-core keeps a component whose required prop is a `$variable`
     * or a query result still loading; only a prop missing or `null` in the program drops it): the
     * component draws nothing this run, and its parent gets no handle for it (react-lang hands the parent
     * the element without that prop). Generated readers call it. Nothing for a model (its parent reads the empty value).
     */
    @OpenUIInternalApi
    public fun markPending() {
        if (node.kind == NodeKind.View) run?.pending = true
    }

    /** Adds [reports] (another read's type reports, by key) to this run's. */
    internal fun replay(reports: Map<String, OpenUIError>) {
        val r = run ?: return
        val map = r.reports ?: LinkedHashMap<String, OpenUIError>(reports.size).also { r.reports = it }
        var changed = false
        for ((k, e) in reports) if (map[k] != e) { map[k] = e; changed = true }
        if (changed) r.changed()
    }

    /** The one component of a component prop (`OpenUIPropType.Component`), or null while it is absent. */
    public fun childOf(prop: String): OpenUIChild? =
        (content.slot(prop)?.firstOrNull { it is OpenUISlotItem.Child })?.let { OpenUIChild(it, null) }

    /**
     * Declares that this run draws nothing (react-ui returns null: a closed Modal, empty Tabs):
     * emit no layout node and call this. Compose layouts (Stack, Card, Buttons) have no box for a
     * component that emits nothing, so they add no gap for it; the render observer reads the
     * declaration as [OpenUINodeInfo.drawsNothing]. Placeholders keep their box.
     */
    public fun drawsNothing() {
        run?.drawsNothing = true
    }

    private fun partContext(n: Node): OpenUIComponentContext {
        // A change to the part reruns this component.
        reads.add(n.contentState)
        return OpenUIComponentContext(n, n.content, session, reads, run = run)
    }

    /**
     * The binding prop [prop] of a typed component (what openui-ksp generates for an `OpenUIBinding<T>`
     * parameter): the variable when the model passed `$var`, else the value stored under [prop] in
     * the message's state (in the enclosing form's entry inside a Form), else the literal. [decode] reads a stored value as a `T` (null when it is not one), [encode]
     * writes one; [empty] is the value while there is none.
     */
    @OpenUIInternalApi
    public fun <T> binding(prop: String, empty: T, decode: (OpenUIValue) -> T?, encode: (T) -> OpenUIValue): OpenUIBinding<T> {
        val r = raw(prop)
        val target = r as? LangBinding
        val literal = if (target != null) OpenUIValue.NULL else value(prop)
        return OpenUIBinding(OpenUIBinding.Stored(session, node, prop, target, literal, empty, decode, encode))
    }

    /**
     * The action prop [prop] as an [OpenUIActionPlan] (what generated `OpenUIActionPlan?` parameters
     * get): calling it runs the plan with the label [pressLabel] chooses. Null when the model wrote no
     * action.
     * Equal for the same prop, plan and label, so a component taking it skips when nothing changed.
     */
    public fun actionPlan(prop: String): OpenUIActionPlan? {
        // Also while the message streams (react-lang): a component's `enabled` stops a real tap then.
        val action = action(prop) ?: return null
        val n = node
        return OpenUIActionPlan(action, pressLabel(action), n to prop) { label, validate, form, itemContext ->
            session.actions.press(n, label, action, validate, true, itemContext, form = form)
        }
    }

    /**
     * This component's [OpenUITrigger] (what generated components provide as [LocalOpenUITrigger]):
     * react-lang triggerAction bound to this component's form.
     */
    @OpenUIInternalApi
    public val trigger: OpenUITrigger get() = NodeTrigger(session, node)

    /** This component instance, for [OpenUIForm] (what generated components provide around their body). */
    @OpenUIInternalApi
    public val owner: OpenUIOwner get() = OpenUIOwner(session, node)

    /**
     * A component prop's children of any type as [OpenUIChildren] (what generated `OpenUIChildren`
     * parameters get). As react-lang hands an `any[]` prop over: item for item as written, so null, a
     * plain object and a nested array are items too ([OpenUIChild.value]); only drawing skips them or,
     * for a nested array, draws its items in place.
     */
    public fun anyChildren(prop: String): OpenUIChildren {
        val flat = childrenOf(prop).map { c ->
            (c.entry as? OpenUISlotItem.Child)?.let { e -> c.withComponent(e.node.definition.handleOf(this, c)) } ?: c
        }
        val raw = value(prop) as? OpenUIArray ?: return OpenUIChildren(flat)
        val byIndex = flat.groupBy { it.entry.index }
        val out = ArrayList<OpenUIChild>(raw.size)
        for (i in 0 until raw.size) {
            val item = raw[i]
            when {
                item is OpenUIArray -> out.add(OpenUIChild.raw(item, i, byIndex[i] ?: emptyList()))
                // A component, string, number or boolean: its entry (none when the walk stopped at a limit).
                item is OpenUIElement || byIndex[i] != null -> byIndex[i]?.firstOrNull()?.let(out::add)
                else -> out.add(OpenUIChild.raw(item, i))
            }
        }
        return OpenUIChildren(out)
    }

    /**
     * Reports that the number in [prop] was not an integer and was rounded for an Int prop: a
     * `type-mismatch` warning (the rest renders), once per component and prop, after the stream (a run
     * that does not report it withdraws it). Components generated by `openui-ksp` call it.
     */
    public fun reportRounded(prop: String) {
        val r = run ?: return
        val got = value(prop).numberOrNull() ?: return
        val key = "${node.id}:round:$prop"
        // The shared contract's wording (packages/native-contract intended-diffs.json, owner verdict b); rounded as JavaScript Math.round.
        val rounded = OpenUIValue.of(kotlin.math.floor(got + 0.5)).toJsString()
        val error = OpenUIError(ErrorSource.Runtime, ErrorCode.TypeMismatch,
            "$typeName.$prop expects a whole number but got ${OpenUIValue.of(got).toJsString()}; it is rounded to $rounded",
            null, typeName, prop, hint = "Pass a whole number to $typeName.$prop", severity = ErrorSeverity.Warning)
        report(r, key, error)
    }

    /**
     * Reports that the value in union prop [prop] fits none of its cases: `type-mismatch`, after the
     * stream, once per component and prop (react-lang 1.3 does not check unions; differs on purpose).
     * A component in a union that [holdsComponents] (a wrong child) is not reported, nor an absent
     * value; a component in a union of values is. Components generated by `openui-ksp` call it.
     */
    public fun reportMismatch(prop: String, holdsComponents: Boolean = true) {
        val r = run ?: return
        val v = value(prop)
        if (v.isNull || holdsComponents && v is OpenUIElement) return
        val got = when {
            v is OpenUIElement -> "component ${v.typeName}"
            v is OpenUIArray -> "array"
            v.stringOrNull() != null -> "string"
            v.numberOrNull() != null -> "number"
            v.boolOrNull() != null -> "boolean"
            else -> "object"
        }
        val key = "${node.id}:type:$prop"
        val el = node.element ?: content.element
        val error = OpenUIError(ErrorSource.Runtime, ErrorCode.TypeMismatch,
            "Component \"$typeName\": prop \"$prop\" got $got, which fits none of its types", el?.statementId, typeName, prop,
            hint = "Pass one of the types the signature lists for \"$prop\"")
        report(r, key, error)
    }

    /**
     * Reports that [child], a component in the slot [prop] (a prop, or an object prop's field by dotted
     * path), is none of the components the slot's type lists: a `type-mismatch` warning, after the stream
     * (react-lang draws it; a typed slot cannot hold it, so it and what is inside it are not drawn). Null, for
     * the generated reader to return. Components generated by `openui-ksp` call it.
     */
    @OpenUIInternalApi
    public fun wrongChild(prop: String, child: OpenUIChild): Nothing? {
        val r = run ?: return null
        val e = child.entry as? OpenUISlotItem.Child ?: return null
        val key = "${node.id}:child:$prop:${e.node.id}"
        val el = node.element ?: content.element
        val error = OpenUIError(ErrorSource.Runtime, ErrorCode.TypeMismatch,
            "Component \"$typeName\": prop \"$prop\" got component ${e.typeName}, which fits none of its types; it is not drawn",
            el?.statementId, typeName, prop, hint = "Pass one of the components the signature lists for \"$prop\"", severity = ErrorSeverity.Warning)
        report(r, key, error)
        return null
    }

    /** Stores [error] under [key] in this run's reports, once: an unchanged report changes nothing. */
    private fun report(r: NodeRun, key: String, error: OpenUIError) {
        val map = r.reports ?: LinkedHashMap<String, OpenUIError>(2).also { r.reports = it }
        if (map[key] == error) return
        map[key] = error
        r.changed()
    }

    /** The label an action plan runs with: its first non-empty `@ToAssistant` message, else the component's name. */
    internal fun pressLabel(action: OpenUIActionPlanValue?): String = action?.let(::toAssistantMessage) ?: node.typeName

    /** True while the message streams (react-lang useIsStreaming), read as this run's dependency. A test hook (RenderCountTest, TestLibraries). */
    internal val isStreaming: Boolean
        get() {
            reads.add(session.streamingSignal)
            return session.streamingSignal.value
        }
}

/** A component's [OpenUITrigger]: equal for the same component instance, so providing it again changes nothing. */
private class NodeTrigger(private val session: OpenUISession, private val node: Node) : OpenUITrigger {
    override fun invoke(label: String, action: OpenUIActionPlan?, validateForm: Boolean, itemContext: OpenUIValue?) {
        val validate = validateForm && com.openui.compose.runtime.Actions.validates(action?.plan)
        if (action != null) action.run(label, validate, itemContext = itemContext)
        else session.actions.press(node, label, null, validate, true, itemContext)
    }

    override fun equals(other: Any?): Boolean = other is NodeTrigger && other.node === node && other.session === session
    override fun hashCode(): Int = System.identityHashCode(node)
}
