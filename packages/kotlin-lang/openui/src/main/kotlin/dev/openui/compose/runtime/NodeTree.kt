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
    private companion object {
        /** Values the walks visit per pass to find components (data included), as Swift's walk budget. */
        const val WALK_STEPS = 200_000
    }

    private var nextId = 1L
    private val placeholders = HashMap<String, OpenUIComponentDefinition>()

    var root: Node? = null
        private set

    /** The limit errors of the last reconcile, in tree order. */
    val limitErrors = ArrayList<OpenUIError>()

    private var count = 0
    /** Values walked this pass (data included), against [WALK_STEPS]. */
    private var steps = 0
    private var stepsReported = false
    private var budgetReported = false
    private var depthReported = false

    fun reconcile(el: OpenUIElement?): Node? {
        limitErrors.clear()
        count = 0
        steps = 0
        stepsReported = false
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
        val paths = HashMap<String, Array<String>>(2)
        for (key in el.props.keys) {
            // Past the entry budget nothing more is walked.
            if (budgetReported || stepsReported) break
            var v = el.props[key] ?: continue
            val declared = n.definition.prop(key)
            val cut = cutText(v, el, key)
            if (cut !== v) {
                v = cut
                (overrides ?: HashMap<String, OpenUIValue>(2).also { overrides = it })[key] = cut
            }
            if (v is OpenUIElement || v is OpenUIArray) {
                val holder = ArrayList<Node?>()
                val held = ArrayList<String>()
                val drawn = declared == null || drawsScalars(declared.type)
                slots.add(key to entries(previous(n, key), v, depth + 1, holder, held, el, key, drawn))
                children[key] = holder.toTypedArray()
                paths[key] = held.toTypedArray()
                // Components inside the objects of an `any` prop (`[{label: Tag("x")}]`) are children too,
                // by path (`items[0].label`), so OpenUIRender(value[0]["label"]) draws them (react-lang renderNode).
                if (v is OpenUIArray && declared != null && isAny(declared.type)) {
                    val out = objectSlots ?: ArrayList<Pair<String, List<OpenUISlotItem>>>(2).also { objectSlots = it }
                    anyObjects(n, v, key, depth + 1, children, paths, out, el)
                }
            } else if (v is OpenUIObject && holdsElement(v, 0, intArrayOf(limits.nodes))) {
                val out = objectSlots ?: ArrayList<Pair<String, List<OpenUISlotItem>>>(2).also { objectSlots = it }
                objectEntries(n, v, key, depth + 1, children, paths, out, el)
            }
        }
        n.children = children
        n.childPaths = paths
        n.element = el
        n.subtreeCount = count - startCount
        n.subtreeLimitErrors = if (limitErrors.size > startErrors) ArrayList(limitErrors.subList(startErrors, limitErrors.size)) else emptyList()
        val c = NodeContent(el, slots, overrides, objectSlots ?: emptyList())
        if (c != n.content) n.content = c
        return n
    }

    /** [n]'s children in prop [key] by position path, from the last reconcile. */
    private fun previous(n: Node, key: String): Map<String, Node>? {
        val nodes = n.children[key] ?: return null
        val at = n.childPaths[key] ?: return null
        val out = HashMap<String, Node>(nodes.size)
        for (i in nodes.indices) nodes[i]?.let { out[at[i]] = it }
        return out
    }

    /**
     * The entries of one slot prop: components and strings in order, nested arrays walked in
     * place. A child is keyed by its position path in the prop, as react-lang keys it (`Fragment key={i}`
     * per array item, nested for a nested array), so an earlier item appearing or an `@Each` growing
     * never shifts a later sibling's node. Every value visited (data included) is charged to the walk
     * budget, so shared arrays (a DAG) cannot multiply the work; the node cap counts what is drawn:
     * components, and scalars when the prop is [drawn] as children (data a component reads itself does not).
     */
    private fun entries(
        old: Map<String, Node>?, value: OpenUIValue, depth: Int,
        holder: ArrayList<Node?>, held: ArrayList<String>, owner: OpenUIElement, prop: String, drawn: Boolean,
    ): List<OpenUISlotItem> {
        val out = ArrayList<OpenUISlotItem>()
        var top = 0
        /** False when a budget ran out: stop walking. */
        fun visit(item: OpenUIValue, d: Int, path: String): Boolean {
            if (!step(owner, prop)) return false
            when (item) {
                is OpenUIElement -> {
                    if (d >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return true }
                    if (!charge(owner, prop)) return false
                    val prev = old?.get(path)?.takeIf { it.typeName == item.typeName }
                    val child = node(prev, item, d)
                    holder.add(child)
                    held.add(path)
                    out.add(OpenUISlotItem.Child(child, top))
                }
                is OpenUIArray -> {
                    if (d >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return true }
                    for (i in 0 until item.size) {
                        if (drawn && budgetReported) return false
                        if (!visit(item[i], d + 1, if (path.isEmpty()) "$i" else "$path.$i")) return false
                    }
                }
                is ValueStr, is ValueNum, is ValueBool -> {
                    if (drawn && !charge(owner, prop)) return false
                    out.add(OpenUISlotItem.Scalar(cutText(item, owner, prop), top))
                }
                // null, plain objects, actions and bindings are not entries (CONTRACT section 3 rule 4).
                else -> Unit
            }
            return true
        }
        if (value is OpenUIArray) {
            if (depth >= OpenUILimits.NESTING_LIMIT) { depthError(owner, prop); return out }
            for (i in 0 until value.size) {
                if (!visit(value[i], depth + 1, "$i")) break
                top++
            }
        } else visit(value, depth, "")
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
        n: Node, v: OpenUIObject, path: String, depth: Int, children: HashMap<String, Array<Node?>>,
        paths: HashMap<String, Array<String>>, out: ArrayList<Pair<String, List<OpenUISlotItem>>>, owner: OpenUIElement,
    ) {
        if (depth >= OpenUILimits.NESTING_LIMIT) { depthError(owner, path); return }
        for (k in v.keys) {
            // Every key looked at is charged to the walk budget, so shared objects cannot multiply the work.
            if (budgetReported || !step(owner, path)) return
            val x = v[k] ?: continue
            val sub = "$path.$k"
            when {
                x is OpenUIElement || (x is OpenUIArray && (0 until x.size).any { x[it] is OpenUIElement }) -> {
                    val holder = ArrayList<Node?>()
                    val held = ArrayList<String>()
                    out.add(sub to entries(previous(n, sub), x, depth + 1, holder, held, owner, sub, true))
                    children[sub] = holder.toTypedArray()
                    paths[sub] = held.toTypedArray()
                }
                x is OpenUIObject && holdsElement(x, 0, intArrayOf(limits.nodes - count)) -> objectEntries(n, x, sub, depth + 1, children, paths, out, owner)
            }
        }
    }

    /**
     * The objects inside the array [v] of an `any` prop, at any array depth: each one holding a
     * component is walked as [objectEntries] does, under its path (`items[0]`, `items[0][1]`).
     */
    private fun anyObjects(
        n: Node, v: OpenUIArray, path: String, depth: Int, children: HashMap<String, Array<Node?>>,
        paths: HashMap<String, Array<String>>, out: ArrayList<Pair<String, List<OpenUISlotItem>>>, owner: OpenUIElement,
    ) {
        if (depth >= OpenUILimits.NESTING_LIMIT) return
        for (i in 0 until v.size) {
            // Every item looked at is charged to the walk budget, so shared arrays (a DAG) cannot multiply the work.
            if (budgetReported || !step(owner, path)) return
            when (val x = v[i]) {
                is OpenUIArray -> anyObjects(n, x, "$path[$i]", depth + 1, children, paths, out, owner)
                is OpenUIObject -> if (holdsElement(x, 0, intArrayOf(limits.nodes - count))) objectEntries(n, x, "$path[$i]", depth + 1, children, paths, out, owner)
                else -> Unit
            }
        }
    }

    /**
     * A type holding `any` values: an `OpenUIValue` prop, named, optional, or the items of a list or map of
     * them (react-lang renderNode draws an element anywhere in such a value).
     */
    private fun isAny(type: OpenUIPropType, depth: Int = 0): Boolean = depth < 32 && when (type) {
        OpenUIPropType.AnyValue -> true
        is OpenUIPropType.Named -> isAny(type.type, depth + 1)
        is OpenUIPropType.Nullable -> isAny(type.type, depth + 1)
        is OpenUIPropType.ArrayOf -> isAny(type.item, depth + 1)
        is OpenUIPropType.Record -> isAny(type.value, depth + 1)
        else -> false
    }

    /** A string within [OpenUILimits.textCharacters]: past it cut (on a code point) and reported; [v] itself otherwise. */
    private fun cutText(v: OpenUIValue, owner: OpenUIElement, prop: String): OpenUIValue {
        val max = limits.textCharacters.coerceAtLeast(0)
        if (v !is ValueStr || v.value.length <= max) return v
        limitErrors.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
            "Component \"${owner.typeName}\": prop \"$prop\" has ${v.value.length} characters; only the first $max are shown",
            owner.statementId, owner.typeName, prop))
        return OpenUIValue.of(v.toJsString(max))
    }

    /** Charges one value walked (data included); false past [WALK_STEPS] (reported once per pass). */
    private fun step(owner: OpenUIElement, prop: String): Boolean {
        if (steps < WALK_STEPS) {
            steps++
            return true
        }
        if (!stepsReported) {
            stepsReported = true
            limitErrors.add(OpenUIError(ErrorSource.Runtime, ErrorCode.SizeLimit,
                "The message has more than $WALK_STEPS values to search for components; the rest is not shown",
                owner.statementId, owner.typeName, prop, hint = "Pass less data in component props, or page it"))
        }
        return false
    }

    /**
     * Whether a prop's scalars are drawn as children: a prop that holds components, or a list of `any`
     * (react-lang `renderNode(props.children)` of an `any[]`). Other data is read by the component itself.
     */
    private fun drawsScalars(type: OpenUIPropType, depth: Int = 0): Boolean = depth < 32 && (holdsComponents(type, depth) ||
        when (type) {
            is OpenUIPropType.Named -> drawsScalars(type.type, depth + 1)
            is OpenUIPropType.Nullable -> drawsScalars(type.type, depth + 1)
            is OpenUIPropType.ArrayOf -> type.item.let { it is OpenUIPropType.AnyValue || drawsScalars(it, depth + 1) }
            else -> false
        })

    private fun holdsComponents(type: OpenUIPropType, depth: Int): Boolean = depth < 32 && when (type) {
        is OpenUIPropType.Component -> true
        is OpenUIPropType.Named -> holdsComponents(type.type, depth + 1)
        is OpenUIPropType.Nullable -> holdsComponents(type.type, depth + 1)
        is OpenUIPropType.ArrayOf -> holdsComponents(type.item, depth + 1)
        is OpenUIPropType.Record -> holdsComponents(type.value, depth + 1)
        is OpenUIPropType.Union -> type.types.any { holdsComponents(it, depth + 1) }
        is OpenUIPropType.ObjectOf -> type.fields.any { holdsComponents(it.type, depth + 1) }
        else -> false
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
