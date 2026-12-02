package dev.openui.compose.runtime

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.referentialEqualityPolicy
import dev.openui.compose.OpenUIArray
import dev.openui.compose.OpenUIComponentDefinition
import dev.openui.compose.OpenUIElement
import dev.openui.compose.OpenUISlotItem
import dev.openui.compose.OpenUIError
import dev.openui.compose.OpenUILimits
import dev.openui.compose.OpenUINodeInfo
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIValue

/** The identity one form's validation is kept under: an `OpenUIForm`'s. */
internal class FormKey

/**
 * One form around the views drawn inside it (react-lang FormNameContext + FormValidationContext):
 * its [name] and the [key] its validation is kept under. Equal for the same form.
 */
internal data class FormRef(val name: String, val key: FormKey)

/** Where a node's view is drawn: by which NodeHost ([token]) and in which form ([form], react-lang FormNameContext). */
internal class NodeHosting(val token: Any, val form: FormRef?)

/** How a node is drawn: by its own view, by its parent, or as an empty placeholder. */
internal enum class NodeKind { View, Part, Placeholder }

/**
 * One component instance of a message (react-lang: one rendered ElementNode). Its identity is its
 * place: the parent keeps it under (prop name, index within the prop) for as long as the type
 * there stays the same (React `Fragment key={i}`), so its composable keeps its state while text
 * streams in. [content] is the only observed field; it is assigned only when it differs.
 */
@Stable
internal class Node(val id: Long, val typeName: String, val definition: OpenUIComponentDefinition, private val store: StateStore, val limits: OpenUILimits) {
    val kind: NodeKind = when {
        definition.isPlaceholder -> NodeKind.Placeholder
        definition.model -> NodeKind.Part
        else -> NodeKind.View
    }

    /** The observed content; read through [content]. */
    val contentState: MutableState<NodeContent> = mutableStateOf(NodeContent.EMPTY, referentialEqualityPolicy())
    var content: NodeContent by contentState

    // Reconcile bookkeeping, never observed.
    /** The element last reconciled into this node (the identity skip compares it). */
    var element: OpenUIElement? = null
    /** Child nodes by prop name, in order within the prop. */
    var children: HashMap<String, Array<Node?>> = HashMap(0)
    /** Each child's position path in its prop (react-lang's keys: `2`, `2.0` for a nested array), parallel to [children]. */
    var childPaths: HashMap<String, Array<String>> = HashMap(0)

    /** [descendant]'s index, and the [children] it was built from (a reconcile that changes the subtree replaces them). */
    private var descendants: java.util.IdentityHashMap<OpenUIElement, ArrayList<Node>>? = null
    private var descendantsOf: HashMap<String, Array<Node?>>? = null

    /**
     * The node drawn for the [occurrence]th place of [element] under this one (the same element
     * instance: a statement listed twice, `[a, a]`, has a node per place, in the order its slot holds
     * them), or null. The subtree is indexed once per change, not walked per call.
     */
    fun descendant(element: OpenUIElement, occurrence: Int = 0): Node? {
        var index = descendants
        if (index == null || descendantsOf !== children) {
            index = java.util.IdentityHashMap()
            val stack = ArrayList<Node>()
            stack.add(this)
            while (stack.isNotEmpty()) {
                val n = stack.removeAt(stack.size - 1)
                for (list in n.children.values) for (c in list) {
                    if (c == null) continue
                    c.element?.let { index.getOrPut(it) { ArrayList(1) }.add(c) }
                    stack.add(c)
                }
            }
            descendants = index
            descendantsOf = children
        }
        return index[element]?.getOrNull(occurrence)
    }
    /**
     * Where this node's view is drawn, while it is (react-lang FormNameContext: a Form component's view
     * or an `OpenUIForm` around it). NodeHost sets it before the component runs and clears it when the
     * view leaves the composition. Every read and write of the node's form goes through [form].
     */
    var hosting: NodeHosting? = null

    /** The form this node belongs to: where its view is drawn (an `OpenUIForm` around it); null outside a form or while not drawn. */
    val form: FormRef? get() = hosting?.form

    /** The validation key of [form]. */
    val formScope: FormKey? get() = form?.key

    /** The name of [form] (react-lang useFormName); null outside a form. */
    val formName: String? get() = form?.name
    /** Entries this subtree charged against the node budget, and the limit errors it raised (replayed on a skip). */
    var subtreeCount: Int = 0
    var subtreeLimitErrors: List<OpenUIError> = emptyList()

    /** The last run of the component's entry declared that it draws nothing (OpenUIComponentContext.drawsNothing). */
    var drawsNothing: Boolean = false

    /** The typed read of this node's props, when a generated component reads them (OpenUIDecoder); made on first use. */
    var typed: dev.openui.compose.TypedNode? = null

    /** The read-only view an observer receives; one per node. */
    val info: OpenUINodeInfo by lazy(LazyThreadSafetyMode.NONE) { OpenUINodeInfo(this) }

    /** A state value, for [OpenUINodeInfo]'s bound props. */
    fun storeValue(key: String): OpenUIValue? = store.get(key)

    override fun toString(): String = "Node($id $typeName)"
}

/**
 * What a node shows: its element's props, with each slot prop (a component or an array) turned
 * into entries in order. Equal contents draw the same, so an equal
 * content is never assigned: slot entries compare child nodes by identity (a child that changed
 * updates itself) and data props by value.
 */
internal class NodeContent(
    val element: OpenUIElement?,
    /** Slot props in prop order: name and entries. */
    val slots: List<Pair<String, List<OpenUISlotItem>>>,
    /** Props replaced by a limit (a cut array, a clamped number). */
    val overrides: Map<String, OpenUIValue>?,
    /**
     * Components held in plain object props, by dotted path (`footer.button`), in prop order. They
     * are children like slot entries, but not tree children (CONTRACT section 3 rule 4: plain
     * objects are not walked), so they are kept apart from [slots].
     */
    val objectSlots: List<Pair<String, List<OpenUISlotItem>>> = emptyList(),
) {
    /** A prop as reconciled (after limits); null when absent. */
    fun prop(name: String): OpenUIValue? = overrides?.get(name) ?: element?.props?.get(name)

    fun slot(name: String): List<OpenUISlotItem>? {
        for (s in slots) if (s.first == name) return s.second
        for (s in objectSlots) if (s.first == name) return s.second
        return null
    }

    /** Whether prop [name] holds object slots (`name.x`). */
    private fun holdsObjectSlots(name: String): Boolean {
        for (s in objectSlots) if (s.first.length > name.length && s.first.startsWith(name) && s.first[name.length] == '.') return true
        return false
    }

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is NodeContent) return false
        if (overrides != other.overrides || slots != other.slots || objectSlots != other.objectSlots) return false
        val a = element ?: return other.element == null
        val b = other.element ?: return false
        if (a === b) return true
        if (a.typeName != b.typeName) return false
        val keys = a.props.keys
        if (keys != b.props.keys) return false
        for (k in keys) {
            val x = a.props[k]
            val y = b.props[k]
            if (x === y) continue
            // A slot prop's child components update themselves (compared by node in [slots]), but
            // its data items (objects, nulls, nested values a `$variable` gave) are compared here.
            if (slot(k) != null || holdsObjectSlots(k)) { if (!sameData(x, y, 0)) return false } else if (x != y) return false
        }
        return true
    }

    /**
     * Equal data in two slot values, with any two child components of the same type counted as
     * equal (their own nodes compare their props). Walks arrays and objects in place, never into
     * components, and at most [SAME_DATA_BUDGET] items: shared arrays (a DAG) cannot multiply the
     * work; past the budget the values count as different (the node reruns, as before).
     */
    private fun sameData(x: OpenUIValue?, y: OpenUIValue?, depth: Int, budget: IntArray = intArrayOf(SAME_DATA_BUDGET)): Boolean {
        if (x === y) return true
        if (--budget[0] < 0) return false
        if (x is OpenUIElement || y is OpenUIElement) return x is OpenUIElement && y is OpenUIElement && x.typeName == y.typeName
        // Past the nesting budget the tree shows nothing more, so deeper data cannot differ visibly.
        if (depth >= OpenUILimits.NESTING_LIMIT) return true
        if (x is OpenUIArray && y is OpenUIArray) {
            if (x.size != y.size) return false
            for (i in 0 until x.size) if (!sameData(x[i], y[i], depth + 1, budget)) return false
            return true
        }
        if (x is OpenUIObject && y is OpenUIObject) {
            val keys = x.keys
            if (keys != y.keys) return false
            for (k in keys) if (!sameData(x[k], y[k], depth + 1, budget)) return false
            return true
        }
        return x == y
    }

    override fun hashCode(): Int = (element?.typeName?.hashCode() ?: 0) * 31 + slots.size

    companion object {
        val EMPTY: NodeContent = NodeContent(null, emptyList(), null)

        /** Items one content comparison visits at most (the default node budget). */
        const val SAME_DATA_BUDGET: Int = 10_000
    }
}
