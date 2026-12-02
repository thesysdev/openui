package dev.openui.compose.runtime

import dev.openui.compose.ErrorCode
import dev.openui.compose.ErrorSource
import dev.openui.compose.OpenUIArray
import dev.openui.compose.OpenUIComponentDefinition
import dev.openui.compose.OpenUIElement
import dev.openui.compose.OpenUISlotItem
import dev.openui.compose.OpenUIError
import dev.openui.compose.OpenUILibrary
import dev.openui.compose.OpenUILimits
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIPropType
import dev.openui.compose.OpenUIValue
import dev.openui.compose.ValueBool
import dev.openui.compose.ValueNum
import dev.openui.compose.ValueStr

/**
 * Turns each evaluated root into the node tree the views draw (react-lang renderDeep, with
 * positional identity). It applies the session's limits in one place: one depth counter per
 * element and array level, one entry budget for the whole message, and the text cap;
 * past a limit it keeps what fits and records a structured error. A subtree whose element is the
 * same instance as last time (lang-core returns static subtrees unchanged) is skipped, with its
 * entry count and limit errors replayed.
 */
internal class NodeTree(private val library: OpenUILibrary, private val limits: OpenUILimits, private val store: StateStore) {
    private var nextId = 1L
    private val placeholders = HashMap<String, OpenUIComponentDefinition>()

    var root: Node? = null
        private set

    /** The limit errors of the last reconcile, in tree order. */
    val limitErrors = ArrayList<OpenUIError>()

    private var count = 0
    private var budgetReported = false
    private var depthReported = false

    fun reconcile(el: OpenUIElement?): Node? {
        limitErrors.clear()
        count = 0
        budgetReported = false
        depthReported = false
        val old = root
        root = if (el == null) null else node(old?.takeIf { it.typeName == el.typeName }, el, 0)
        return root
    }

    private fun definition(type: String): OpenUIComponentDefinition =
        library.definitions[type] ?: placeholders.getOrPut(type) { OpenUIComponentDefinition.placeholder(type) }

    private fun node(old: Node?, el: OpenUIElement, depth: Int): Node {
        val n = old ?: Node(nextId++, el.typeName, definition(el.typeName), store, limits)
        if (n.element === el && count + n.subtreeCount <= limits.nodes) {
            count += n.subtreeCount
            limitErrors.addAll(n.subtreeLimitErrors)
            return n
        }
        val startCount = count
        val startErrors = limitErrors.size
        val slots = ArrayList<Pair<String, List<OpenUISlotItem>>>(2)
        var objectSlots: ArrayList<Pair<String, List<OpenUISlotItem>>>? = null
        var overrides: HashMap<String, OpenUIValue>? = null
        val children = HashMap<String, Array<Node?>>(2)
        for (key in el.props.keys) {
            // Past the entry budget nothing more is walked.
            if (budgetReported) break
            var v = el.props[key] ?: continue
            val declared = n.definition.prop(key)
            val cut = cutText(v, el, key)
            if (cut !== v) {
                v = cut
                (overrides ?: HashMap<String, OpenUIValue>(2).also { overrides = it })[key] = cut
            }
            if (v is OpenUIElement || v is OpenUIArray) {
                val holder = ArrayList<Node?>()
                slots.add(key to entries(n.children[key], v, depth + 1, holder, el, key))
                children[key] = holder.toTypedArray()
                // Components inside the objects of an `any` prop (`[{label: Tag("x")}]`) are children too,
                // by path (`items[0].label`), so OpenUIRender(value[0]["label"]) draws them (react-lang renderNode).
                if (v is OpenUIArray && declared != null && isAny(declared.type)) {
                    val out = objectSlots ?: ArrayList<Pair<String, List<OpenUISlotItem>>>(2).also { objectSlots = it }
                    anyObjects(n, v, key, depth + 1, children, out, el)
                }
            } else if (v is OpenUIObject && holdsElement(v, 0, intArrayOf(limits.nodes))) {
                val out = objectSlots ?: ArrayList<Pair<String, List<OpenUISlotItem>>>(2).also { objectSlots = it }
                objectEntries(n, v, key, depth + 1, children, out, el)
            }
        }
        n.children = children
        n.element = el
        n.subtreeCount = count - startCount
        n.subtreeLimitErrors = if (limitErrors.size > startErrors) ArrayList(limitErrors.subList(startErrors, limitErrors.size)) else emptyList()
        val c = NodeContent(el, slots, overrides, objectSlots ?: emptyList())
        if (c != n.content) n.content = c
        return n
    }

    /**
     * The entries of one slot prop: components and strings in order, nested arrays walked in
     * place. Every item visited (arrays, nulls and objects too) is charged against the budget,
     * and the walk stops when it runs out, so shared arrays (a DAG) cannot multiply the work.
     */
    private fun entries(
        old: Array<Node?>?, value: OpenUIValue, depth: Int,
        holder: ArrayList<Node?>, owner: OpenUIElement, prop: String,
    ): List<OpenUISlotItem> {
        val out = ArrayList<OpenUISlotItem>()
        var top = 0
        /** False when the budget ran out: stop walking. */
        fun visit(item: OpenUIValue, d: Int): Boolean {
            if (!charge(owner, prop)) return false
            when (item) {
                is OpenUIElement -> {
                    val index = holder.size
                    holder.add(null)
                    if (d >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return true }
                    val prev = old?.getOrNull(index)?.takeIf { it.typeName == item.typeName }
                    val child = node(prev, item, d)
                    holder[index] = child
                    out.add(OpenUISlotItem.Child(child, top))
                }
                is OpenUIArray -> {
                    if (d >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return true }
                    for (x in item.items) if (!visit(x, d + 1)) return false
                }
                is ValueStr, is ValueNum, is ValueBool -> {
                    holder.add(null)
                    out.add(OpenUISlotItem.Scalar(cutText(item, owner, prop), top))
                }
                // null, plain objects, actions and bindings are not entries (CONTRACT section 3 rule 4).
                else -> holder.add(null)
            }
            return true
        }
        if (value is OpenUIArray) {
            if (depth >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return out }
            for (x in value.items) {
                if (!visit(x, depth + 1)) break
                top++
            }
        } else visit(value, depth)
        return out
    }

    /**
     * Whether plain object [v] holds a component in a value or an array value, through nested
     * objects; at most [budget] values are looked at (shared objects cannot multiply the work).
     */
    private fun holdsElement(v: OpenUIObject, depth: Int, budget: IntArray): Boolean {
        if (depth >= OpenUILimits.NESTING_LIMIT) return false
        for (k in v.keys) {
            if (--budget[0] < 0) return false
            when (val x = v[k]) {
                is OpenUIElement -> return true
                is OpenUIArray -> for (i in 0 until x.size) { if (--budget[0] < 0) return false; if (x[i] is OpenUIElement) return true }
                is OpenUIObject -> if (holdsElement(x, depth + 1, budget)) return true
                else -> Unit
            }
        }
        return false
    }

    /**
     * The components inside a plain object prop (react-ui CompositeCardItem `footer: {price, button}`):
     * each component or array value becomes a slot named by its dotted path (`footer.button`), walked
     * like a top-level slot (same identity, budget and depth rules); nested objects are walked in place.
     */
    private fun objectEntries(
        n: Node, v: OpenUIObject, path: String, depth: Int,
        children: HashMap<String, Array<Node?>>, out: ArrayList<Pair<String, List<OpenUISlotItem>>>, owner: OpenUIElement,
    ) {
        if (depth >= OpenUILimits.NESTING_LIMIT) { depthError(owner, path); return }
        for (k in v.keys) {
            // Every key looked at is charged against the node budget, so shared objects cannot multiply the work.
            if (budgetReported || !charge(owner, path)) return
            val x = v[k] ?: continue
            val sub = "$path.$k"
            when {
                x is OpenUIElement || (x is OpenUIArray && (0 until x.size).any { x[it] is OpenUIElement }) -> {
                    val holder = ArrayList<Node?>()
                    out.add(sub to entries(n.children[sub], x, depth + 1, holder, owner, sub))
                    children[sub] = holder.toTypedArray()
                }
                x is OpenUIObject && holdsElement(x, 0, intArrayOf(limits.nodes - count)) -> objectEntries(n, x, sub, depth + 1, children, out, owner)
            }
        }
    }

    /**
     * The objects inside the array [v] of an `any` prop, at any array depth: each one holding a
     * component is walked as [objectEntries] does, under its path (`items[0]`, `items[0][1]`).
     */
    private fun anyObjects(
        n: Node, v: OpenUIArray, path: String, depth: Int,
        children: HashMap<String, Array<Node?>>, out: ArrayList<Pair<String, List<OpenUISlotItem>>>, owner: OpenUIElement,
    ) {
        if (depth >= OpenUILimits.NESTING_LIMIT) return
        for (i in 0 until v.size) {
            if (budgetReported) return
            when (val x = v[i]) {
                is OpenUIArray -> anyObjects(n, x, "$path[$i]", depth + 1, children, out, owner)
                is OpenUIObject -> if (holdsElement(x, 0, intArrayOf(limits.nodes - count))) objectEntries(n, x, "$path[$i]", depth + 1, children, out, owner)
                else -> Unit
            }
        }
    }

    /** `any` (an `OpenUIValue` prop), named or not. */
    private fun isAny(type: OpenUIPropType): Boolean = type is OpenUIPropType.AnyValue || (type is OpenUIPropType.Named && isAny(type.type))

    /** A string within [OpenUILimits.textCharacters]: past it cut (on a code point) and reported; [v] itself otherwise. */
    private fun cutText(v: OpenUIValue, owner: OpenUIElement, prop: String): OpenUIValue {
        val max = limits.textCharacters.coerceAtLeast(0)
        if (v !is ValueStr || v.value.length <= max) return v
        limitErrors.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
            "Component \"${owner.typeName}\": prop \"$prop\" has ${v.value.length} characters; only the first $max are shown",
            owner.statementId, owner.typeName, prop))
        return OpenUIValue.of(v.toJsString(max))
    }

    private fun charge(owner: OpenUIElement, prop: String): Boolean {
        if (count < limits.nodes) {
            count++
            return true
        }
        if (!budgetReported) {
            budgetReported = true
            limitErrors.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
                "The message has more than ${limits.nodes} components and values; the rest is not shown",
                owner.statementId, owner.typeName, prop, hint = "Show fewer items, or page them"))
        }
        return false
    }

    private fun depthError(owner: OpenUIElement, prop: String) {
        if (depthReported) return
        depthReported = true
        limitErrors.add(OpenUIError(ErrorSource.Runtime, ErrorCode.DepthLimit,
            "Nesting exceeds the supported depth (${OpenUILimits.NESTING_LIMIT} levels); the deeper part is not shown",
            owner.statementId, owner.typeName, prop, hint = "Flatten the structure: nest fewer components or arrays"))
    }
}
