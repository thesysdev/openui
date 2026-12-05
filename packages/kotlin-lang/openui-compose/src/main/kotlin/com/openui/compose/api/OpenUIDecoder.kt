// How generated `<Name>Component` classes read a component's props once per change and hand its parent
// a handle that reruns only what reads a changed field (README "Components and props", "Rendering").
package com.openui.compose

import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.runtime.structuralEqualityPolicy
import com.openui.compose.runtime.Node
import com.openui.compose.runtime.NodeKind
import com.openui.compose.runtime.NodeRun
import com.openui.compose.runtime.ReadSet
import com.openui.lang.OpenUIError
import com.openui.lang.OpenUIInternalApi

/**
 * One read of a node's props: the [value] (null when it cannot be read), whether every required prop
 * had a value ([complete]; false while a `$variable` or a query feeding one is pending) and the type
 * reports the read made. Equal reads are one value, so nothing reading it reruns for an equal read.
 */
internal class TypedRead(val value: Any?, val complete: Boolean, val reports: Map<String, OpenUIError>?) {
    override fun equals(other: Any?): Boolean = other is TypedRead && other.value == value && other.complete == complete && other.reports == reports
    override fun hashCode(): Int = (value?.hashCode() ?: 0) * 31 + complete.hashCode()
}

/** What a parent depends on to hold a child: whether it can be read at all, and the child's type reports. */
internal class TypedGate(val present: Boolean, val reports: Map<String, OpenUIError>?) {
    override fun equals(other: Any?): Boolean = other is TypedGate && other.present == present && other.reports == reports
    override fun hashCode(): Int = present.hashCode() * 31 + (reports?.hashCode() ?: 0)
}

/**
 * A node's typed read ([read], recomputed when what it read changes) and its [gate]; one per node, made by its
 * [owner]. [live] is the parents' view of its fields, kept with the node so handles made on every chunk share it.
 */
internal class TypedNode(val owner: OpenUIDecoder<*>, val read: State<TypedRead>, val gate: State<TypedGate>) {
    var live: OpenUILive<*>? = null
}

/**
 * The reader of one typed component's props (what openui-ksp generates as the component class's
 * `__openui_decoder`). It reads a node's props once per change, as snapshot state shared by the
 * component's own draw ([drawn]) and its parent's handle ([handle]): the parent depends only on
 * whether the child can be read, and a handle's fields are read through their own state, so a change
 * inside a child reruns the child, and the parent only where it reads the changed field. Not for app code.
 */
@OpenUIInternalApi
public class OpenUIDecoder<T : Any>(private val type: Class<T>, private val read: (OpenUIComponentContext) -> T?) {
    private fun typed(node: Node, session: OpenUISession): TypedNode {
        node.typed?.takeIf { it.owner === this }?.let { return it }
        val r = derivedStateOf(structuralEqualityPolicy()) {
            val run = NodeRun()
            val v = read(OpenUIComponentContext(node, node.content, session, ReadSet(), run = run))
            TypedRead(v, !run.pending, run.reports?.let { LinkedHashMap(it) })
        }
        // A child that draws nothing (a required prop without a value) is not held either: react-lang hands
        // the parent its element without that prop, which a typed handle cannot hold.
        val gate = derivedStateOf(structuralEqualityPolicy()) { r.value.let { TypedGate(it.value != null && it.complete, it.reports) } }
        return TypedNode(this, r, gate).also { node.typed = it }
    }

    /**
     * The props [ctx]'s component draws with, read once per change; null (it draws nothing) while a
     * required prop has no value.
     */
    public fun drawn(ctx: OpenUIComponentContext): T? {
        val t = typed(ctx.node, ctx.session)
        ctx.reads.add(t.read)
        val r = t.read.value
        r.reports?.let(ctx::replay)
        return if (r.complete) r.value?.let(type::cast) else null
    }

    /**
     * The handle a parent ([parent]) holds for its child component [child], made by [make] from the
     * child's [OpenUILive] and its props now; null for a child that cannot be read or draws nothing. The parent depends
     * only on that, and gets the child's type reports, so a child it reads but does not draw is
     * reported too.
     */
    public fun <H> handle(parent: OpenUIComponentContext, child: OpenUIChild, make: (OpenUILive<T>, T) -> H): H? {
        val n = (child.entry as? OpenUISlotItem.Child)?.node ?: return null
        if (n.kind != NodeKind.View) return null
        val t = typed(n, parent.session)
        parent.reads.add(t.gate)
        val g = t.gate.value
        g.reports?.let(parent::replay)
        if (!g.present) return null
        // The current props without depending on them: the handle's fields read them as state.
        val now = Snapshot.withoutReadObservation { t.read.value.takeIf { it.complete }?.value?.let(type::cast) } ?: return null
        @Suppress("UNCHECKED_CAST")
        val live = (t.live as OpenUILive<T>?)?.also { it.last = now } ?: OpenUILive(t, type, now).also { t.live = it }
        return make(live, now)
    }
}

/**
 * A child component's props as its parent's handles read them: each field through its own state
 * ([field]), so what reads one reruns when that field changes, not for the child's other props. One per
 * child node; a field's state is made the first time it is read. Not for app code.
 */
@OpenUIInternalApi
public class OpenUILive<T : Any> internal constructor(private val node: TypedNode, private val type: Class<T>, initial: T) {
    internal var last: T = initial
    private var fields: Array<State<*>?> = arrayOfNulls(4)

    /** The child's props now (the last ones read, while they cannot be read). */
    private val value: T
        get() {
            val v = node.read.value.takeIf { it.complete }?.value?.let(type::cast) ?: return last
            last = v
            return v
        }

    /** Field [index] of the child's props ([select] reads it), through its own state: equal values do not notify. */
    public fun <R> field(index: Int, select: (T) -> R): R {
        if (index >= fields.size) fields = fields.copyOf(maxOf(index + 1, fields.size * 2))
        @Suppress("UNCHECKED_CAST")
        val state = (fields[index] ?: derivedStateOf(structuralEqualityPolicy()) { select(value) }.also { fields[index] = it }) as State<R>
        return state.value
    }
}
