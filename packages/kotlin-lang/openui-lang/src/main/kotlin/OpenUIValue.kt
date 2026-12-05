package com.openui.lang

/**
 * A value at the evaluation boundary (lang-core: the `unknown` values of evaluated props and state).
 *
 * Closed: null, bool, number, string, array, ordered object, element, action plan, binding. Every
 * instance is deeply immutable and safe to share across threads (a Compose stability configuration
 * may list `com.openui.lang.*`). Containers record their height in O(1) at construction.
 *
 * JavaScript `undefined` is an internal flavour of [Null]: it is kept where JS keeps it apart
 * (`JSON.stringify` drops the key, `String(undefined)`, query cache keys), and is otherwise equal
 * to null. Structural [equals] treats every [Null] as equal, NaN as equal to NaN, and `-0.0` as
 * different from `0.0`; object equality depends on key order.
 */
public sealed class OpenUIValue {
    /** Nesting height in budget units (0 for a leaf). */
    internal open val height: Int get() = 0

    /** This value as the internal static form, created once (a benign race may create two equal ones). */
    @JvmField internal var lowered: Lowered.Value? = null
    internal fun lw(): Lowered.Value = lowered ?: Lowered.Value(this).also { lowered = it }

    /** True for null (and JS `undefined`). */
    public val isNull: Boolean get() = this is Null

    /** JavaScript truthiness: null, false, 0, NaN and "" are false; everything else is true. */
    public val isTruthy: Boolean get() = JsCoercion.truthy(this)

    /** The string, or null for any other value. */
    public fun stringOrNull(): String? = (this as? Str)?.value

    /** The number, or null for any other value. */
    public fun numberOrNull(): Double? = (this as? Num)?.value

    /** The boolean, or null for any other value. */
    public fun boolOrNull(): Boolean? = (this as? Bool)?.value

    /** `JSON.stringify(value)`, iterative. Throws [OpenUIException] (`size-limit`) past [MAX_STRING_LENGTH]. */
    public fun toJson(): String = OrderedJson.encodePublic(this)

    /** JavaScript `String(value)`, iterative: an absent value gives "undefined", null gives "null". */
    public fun toJsString(): String = JsCoercion.toJsStringPublic(this)

    /**
     * [toJsString] for display: at most [maxCharacters] characters, cut on a code point. Arrays are
     * walked only as far as the text reaches (a shared array costs at most [maxCharacters] steps). It never throws.
     */
    public fun toJsString(maxCharacters: Int): String = JsCoercion.toJsString(this, maxCharacters)

    /** lang-core: `null` (and `undefined`, internally). */
    public class Null internal constructor(internal val isAbsent: Boolean) : OpenUIValue() {
        override fun equals(other: Any?): Boolean = other is Null
        override fun hashCode(): Int = 0
        override fun toString(): String = "null"
    }

    /** A JS boolean. */
    public class Bool private constructor(public val value: Boolean) : OpenUIValue() {
        override fun equals(other: Any?): Boolean = other is Bool && other.value == value
        override fun hashCode(): Int = if (value) 1231 else 1237
        override fun toString(): String = value.toString()

        internal companion object {
            internal val TRUE: Bool = Bool(true)
            internal val FALSE: Bool = Bool(false)
        }
    }

    /** A JS number (IEEE double). */
    public class Num(public val value: Double) : OpenUIValue() {
        override fun equals(other: Any?): Boolean = other is Num && java.lang.Double.compare(other.value, value) == 0
        override fun hashCode(): Int = java.lang.Double.valueOf(value).hashCode()
        override fun toString(): String = JsCoercion.numToStr(value)
    }

    /** A JS string (UTF-16). */
    public class Str(public val value: String) : OpenUIValue() {
        override fun equals(other: Any?): Boolean = other is Str && other.value == value
        override fun hashCode(): Int = value.hashCode()
        override fun toString(): String = value
    }

    public companion object {
        /** The null value. */
        public val NULL: Null = Null(false)

        /** JS `undefined` (internal; renders and compares as null). */
        internal val UNDEFINED: Null = Null(true)

        internal val ZERO: Num = Num(0.0)

        public fun of(s: String): Str = Str(s)
        public fun of(d: Double): Num = Num(d)
        public fun of(b: Boolean): Bool = if (b) Bool.TRUE else Bool.FALSE

        /** A number from an Int. */
        public fun of(i: Int): Num = Num(i.toDouble())

        /**
         * A Kotlin value as an OpenUI value: null, String, Boolean, any Number, Char, an enum (its
         * name), Map (string keys, in iteration order), List/Array/Iterable, or an OpenUIValue as is.
         * Anything else, or nesting past 128 levels, throws IllegalArgumentException.
         */
        public fun from(value: Any?): OpenUIValue = fromKotlin(value, 0)

        private fun fromKotlin(value: Any?, depth: Int): OpenUIValue {
            require(depth <= NESTING_LIMIT) { "value nested deeper than $NESTING_LIMIT levels" }
            return when (value) {
                null -> NULL
                is OpenUIValue -> value
                is String -> of(value)
                is Boolean -> of(value)
                is Number -> of(value.toDouble())
                is Char -> of(value.toString())
                is Enum<*> -> of(value.name)
                is Map<*, *> -> OpenUIObject.of(*value.entries.map { (k, v) ->
                    require(k is String) { "map keys must be strings, got ${k?.let { it::class.simpleName }}" }
                    k to fromKotlin(v, depth + 1)
                }.toTypedArray())
                is Array<*> -> OpenUIArray(value.map { fromKotlin(it, depth + 1) })
                is Iterable<*> -> OpenUIArray(value.map { fromKotlin(it, depth + 1) })
                else -> throw IllegalArgumentException("cannot convert ${value::class.qualifiedName} to an OpenUI value (use a Map, List, String, Number, Boolean or null)")
            }
        }

        /** `JSON.parse`, iterative, keeping every key (`__proto__` too). Throws [OpenUIException] (`depth-limit`) past [NESTING_LIMIT]. */
        public fun fromJson(json: String): OpenUIValue = OrderedJson.decodePublic(json)
    }
}

/** An own property of an object value; null for a missing key or a value that is not an object. */
public operator fun OpenUIValue.get(key: String): OpenUIValue? = (this as? OpenUIObject)?.get(key)

/** An array item; null out of range or for a value that is not an array. */
public operator fun OpenUIValue.get(index: Int): OpenUIValue? = (this as? OpenUIArray)?.getOrNull(index)

/** A child that is or holds AST-shaped program data (flags cached at construction, so O(1)). */
internal fun holdsAstData(v: OpenUIValue): Boolean = (v is OpenUIArray && v.hasAstData) || (v is OpenUIObject && v.hasAstData)

/** A read-only list view over an array that is never written after construction. */
internal class ArrayView<T>(private val array: Array<T>) : java.util.AbstractList<T>(), java.util.RandomAccess {
    override val size: Int get() = array.size
    override fun get(index: Int): T = array[index]
}

/** An immutable array (lang-core: a JS array value). The public constructor copies its input. */
public class OpenUIArray internal constructor(
    internal val array: Array<OpenUIValue>,
    internal val isHost: Boolean,
) : OpenUIValue() {
    /** Copies `items`; host-built. */
    public constructor(items: List<OpenUIValue>) : this(items.toTypedArray(), true)

    override val height: Int = heightOf(array)
    @Volatile private var hash = 0
    /** A program array holding AST-shaped program data somewhere (lang-core evaluates it as a prop). */
    internal val hasAstData: Boolean = !isHost && array.any { holdsAstData(it) }

    public val size: Int get() = array.size
    public val items: List<OpenUIValue> = ArrayView(array)

    public operator fun get(i: Int): OpenUIValue = array[i]
    public fun getOrNull(i: Int): OpenUIValue? = if (i >= 0 && i < array.size) array[i] else null

    override fun equals(other: Any?): Boolean = this === other || (other is OpenUIArray && ValueEquality.equal(this, other))
    override fun hashCode(): Int {
        var h = hash
        if (h == 0) { h = ValueEquality.hash(this); hash = h }
        return h
    }
    override fun toString(): String = OrderedJson.encodeLenient(this)

    internal companion object {
        internal val EMPTY: OpenUIArray = OpenUIArray(emptyArray(), false)

        internal fun heightOf(items: Array<OpenUIValue>): Int {
            var h = 0
            for (v in items) if (v.height > h) h = v.height
            return h + 1
        }
    }
}

/**
 * An immutable object with JavaScript key order: integer-like keys ascending, then the others in
 * insertion order (lang-core: a plain JS object). The public constructor copies its input; a
 * repeated key keeps its first position and its last value. Every key, `__proto__` included, is an
 * ordinary own key.
 */
public class OpenUIObject private constructor(frozen: ObjectBuilder.Frozen) : OpenUIValue() {
    internal val keyArray: Array<String> = frozen.keys
    internal val valueArray: Array<OpenUIValue> = frozen.values
    internal val isHost: Boolean = frozen.isHost
    private val index: HashMap<String, Int>? = frozen.index

    internal constructor(keys: Array<String>, values: Array<OpenUIValue>, isHost: Boolean) :
        this(ObjectBuilder.Frozen(keys, values, isHost, ObjectBuilder.indexOf(keys)))

    /** Copies `entries`; host-built. */
    public constructor(entries: List<Pair<String, OpenUIValue>>) : this(ObjectBuilder.fromPairs(entries, true))

    override val height: Int = OpenUIArray.heightOf(valueArray)
    @Volatile private var hash = 0
    /** lang-core isASTNode: a program object whose own `k` names an AST kind (host data never is). */
    internal val isAstNode: Boolean = !isHost && (get("k") as? Str)?.let { AstData.isAstKind(it.value) } == true
    /** This object, or a program value inside it, is AST-shaped program data. */
    internal val hasAstData: Boolean = isAstNode || (!isHost && valueArray.any { holdsAstData(it) })

    public val size: Int get() = keyArray.size
    public val keys: List<String> = ArrayView(keyArray)

    public operator fun get(key: String): OpenUIValue? {
        val i = indexOfKey(key)
        return if (i < 0) null else valueArray[i]
    }

    internal fun indexOfKey(key: String): Int {
        val idx = index
        if (idx != null) return idx[key] ?: -1
        for (i in keyArray.indices) if (keyArray[i] == key) return i
        return -1
    }

    internal fun valueAt(i: Int): OpenUIValue = valueArray[i]

    override fun equals(other: Any?): Boolean = this === other || (other is OpenUIObject && ValueEquality.equal(this, other))
    override fun hashCode(): Int {
        var h = hash
        if (h == 0) { h = ValueEquality.hash(this); hash = h }
        return h
    }
    override fun toString(): String = OrderedJson.encodeLenient(this)

    public companion object {
        public val Empty: OpenUIObject = OpenUIObject(emptyArray(), emptyArray(), false)

        public fun of(vararg pairs: Pair<String, OpenUIValue>): OpenUIObject = OpenUIObject(pairs.asList())
    }
}

/**
 * Insertion-ordered keys and values with lookup by key (an index map past [ObjectBuilder.INDEX_THRESHOLD]
 * keys): an existing key is overwritten in place; [jsOrder] gives JS key order.
 */
internal open class OrderedEntries<V>(capacity: Int) {
    val keys = ArrayList<String>(capacity)
    val values = ArrayList<V>(capacity)
    private var index: HashMap<String, Int>? = null

    val size: Int get() = keys.size

    fun indexOf(key: String): Int {
        val idx = index
        if (idx != null) return idx[key] ?: -1
        for (i in keys.indices) if (keys[i] == key) return i
        return -1
    }

    fun get(key: String): V? { val i = indexOf(key); return if (i < 0) null else values[i] }

    fun set(key: String, value: V) {
        val i = indexOf(key)
        if (i >= 0) { values[i] = value; return }
        keys.add(key)
        values.add(value)
        index?.put(key, keys.size - 1)
        if (index == null && keys.size > ObjectBuilder.INDEX_THRESHOLD) index = ObjectBuilder.indexOf(keys)
    }

    /** `delete o[key]`. */
    fun remove(key: String) {
        val i = indexOf(key)
        if (i < 0) return
        keys.removeAt(i)
        values.removeAt(i)
        val idx = index
        if (idx != null) {
            idx.remove(key)
            for (j in i until keys.size) idx[keys[j]] = j
        }
    }

    /** JS key order: integer-like keys ascending numerically first, then the rest in insertion order; null when that is insertion order. */
    protected fun jsOrder(): IntArray? {
        if (keys.none { ObjectBuilder.isArrayIndex(it) }) return null
        val ints = keys.indices.filter { ObjectBuilder.isArrayIndex(keys[it]) }.sortedWith(Comparator { a, b -> java.lang.Long.compare(keys[a].toLong(), keys[b].toLong()) })
        val rest = keys.indices.filter { !ObjectBuilder.isArrayIndex(keys[it]) }
        return (ints + rest).toIntArray()
    }

    protected fun orderedKeys(order: IntArray?): Array<String> = if (order == null) keys.toTypedArray() else Array(order.size) { keys[order[it]] }
}

/** Builds a [OpenUIObject] in linear time (one stable partition at [build] when an integer-like key was seen). */
internal class ObjectBuilder(capacity: Int) : OrderedEntries<OpenUIValue>(capacity) {
    class Frozen(val keys: Array<String>, val values: Array<OpenUIValue>, val isHost: Boolean, val index: HashMap<String, Int>?)

    fun valueAt(i: Int): OpenUIValue = values[i]

    fun build(isHost: Boolean): OpenUIObject {
        if (size == 0) return if (isHost) OpenUIObject(emptyArray(), emptyArray(), true) else OpenUIObject.Empty
        val frozen = freeze(isHost)
        return OpenUIObject(frozen.keys, frozen.values, isHost)
    }

    fun freeze(isHost: Boolean): Frozen {
        val order = jsOrder()
        val k = orderedKeys(order)
        val v = if (order == null) values.toTypedArray() else Array(order.size) { values[order[it]] }
        return Frozen(k, v, isHost, indexOf(k))
    }

    companion object {
        const val INDEX_THRESHOLD = 8

        fun indexOf(keys: Array<String>): HashMap<String, Int>? = if (keys.size <= INDEX_THRESHOLD) null else indexOf(keys.asList())

        fun indexOf(keys: List<String>): HashMap<String, Int> {
            val m = HashMap<String, Int>(keys.size * 2)
            for (i in keys.indices) m[keys[i]] = i
            return m
        }

        fun fromPairs(entries: List<Pair<String, OpenUIValue>>, isHost: Boolean): Frozen {
            val b = ObjectBuilder(entries.size)
            for (e in entries) b.set(e.first, e.second)
            return b.freeze(isHost)
        }

        /** A canonical array index (`0` .. `2^32 - 2`, no leading zeros): JS orders these first. */
        fun isArrayIndex(k: String): Boolean {
            val n = k.length
            if (n == 0 || n > 10) return false
            if (k[0] == '0') return n == 1
            for (c in k) if (c < '0' || c > '9') return false
            return k.toLong() < 4294967295L
        }
    }
}

/** Iterative structural equality and hashing over value graphs (shared subtrees are compared once per pair). */
internal object ValueEquality {
    fun equal(a: OpenUIValue, b: OpenUIValue): Boolean {
        val left = ArrayList<OpenUIValue>()
        val right = ArrayList<OpenUIValue>()
        val seen = HashSet<Pair<Identity, Identity>>()
        left.add(a)
        right.add(b)
        while (left.isNotEmpty()) {
            val x = left.removeAt(left.size - 1)
            val y = right.removeAt(right.size - 1)
            if (x === y) continue
            when (x) {
                is OpenUIArray -> {
                    if (y !is OpenUIArray || x.array.size != y.array.size) return false
                    if (!seen.add(Pair(Identity(x), Identity(y)))) continue
                    for (i in x.array.indices) { left.add(x.array[i]); right.add(y.array[i]) }
                }
                is OpenUIObject -> {
                    if (y !is OpenUIObject || x.keyArray.size != y.keyArray.size) return false
                    if (!seen.add(Pair(Identity(x), Identity(y)))) continue
                    for (i in x.keyArray.indices) {
                        if (x.keyArray[i] != y.keyArray[i]) return false
                        left.add(x.valueArray[i])
                        right.add(y.valueArray[i])
                    }
                }
                is OpenUIElement -> {
                    if (y !is OpenUIElement || x.typeName != y.typeName || x.statementId != y.statementId ||
                        x.componentId != y.componentId || x.partial != y.partial || x.hasDynamicProps != y.hasDynamicProps) return false
                    left.add(x.props)
                    right.add(y.props)
                }
                is OpenUIActionPlanValue -> {
                    if (y !is OpenUIActionPlanValue || x.stepArray.size != y.stepArray.size) return false
                    if (!seen.add(Pair(Identity(x), Identity(y)))) continue
                    for (i in x.stepArray.indices) {
                        val a = x.stepArray[i]
                        val b = y.stepArray[i]
                        if (!sameStepShape(a, b)) return false
                        val pa = OpenUIActionPlanValue.payload(a)
                        val pb = OpenUIActionPlanValue.payload(b)
                        if ((pa == null) != (pb == null)) return false
                        if (pa != null) { left.add(pa); right.add(pb!!) }
                    }
                }
                is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is ReactiveAssign -> if (x != y) return false
            }
        }
        return true
    }

    /** Iterative post-order hash; children's cached hashes are reused. */
    fun hash(root: OpenUIValue): Int {
        // Order: compute hashes of container children first using an explicit stack.
        val stack = ArrayList<OpenUIValue>()
        val done = java.util.IdentityHashMap<OpenUIValue, Int>()
        stack.add(root)
        while (stack.isNotEmpty()) {
            val v = stack[stack.size - 1]
            if (done.containsKey(v)) { stack.removeAt(stack.size - 1); continue }
            val children: Array<OpenUIValue> = when (v) {
                is OpenUIArray -> v.array
                is OpenUIObject -> v.valueArray
                is OpenUIElement -> arrayOf(v.props)
                is OpenUIActionPlanValue -> v.stepArray.mapNotNull { OpenUIActionPlanValue.payload(it) }.toTypedArray()
                is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is ReactiveAssign -> {
                    done[v] = v.hashCode(); stack.removeAt(stack.size - 1); continue
                }
            }
            var pending = false
            for (c in children) if (isContainer(c) && !done.containsKey(c)) { stack.add(c); pending = true }
            if (pending) continue
            stack.removeAt(stack.size - 1)
            var h = when (v) {
                is OpenUIArray -> 1
                is OpenUIObject -> 2
                is OpenUIActionPlanValue -> { var x = 4; for (st in v.stepArray) x = x * 31 + stepShapeHash(st); x }
                is OpenUIElement -> 3 * 31 + v.typeName.hashCode()
                is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is ReactiveAssign -> v.hashCode()
            }
            if (v is OpenUIObject) for (i in v.keyArray.indices) h = h * 31 + v.keyArray[i].hashCode()
            for (c in children) h = h * 31 + (if (isContainer(c)) done[c]!! else c.hashCode())
            if (h == 0) h = 1
            done[v] = h
        }
        return done[root]!!
    }

    private fun isContainer(v: OpenUIValue): Boolean = v is OpenUIArray || v is OpenUIObject || v is OpenUIElement || v is OpenUIActionPlanValue

    /** Equal steps apart from their payload (compared by the caller's walk). */
    private fun sameStepShape(a: ActionStep, b: ActionStep): Boolean = when (a) {
        is ActionStep.ContinueConversation -> b is ActionStep.ContinueConversation && a.message == b.message
        is ActionStep.Custom -> b is ActionStep.Custom && a.name == b.name
        is ActionStep.Unknown -> b is ActionStep.Unknown
        is ActionStep.Run, is ActionStep.OpenUrl, is ActionStep.SetState, is ActionStep.Reset -> a == b
    }

    /** A step's hash apart from its payload. */
    private fun stepShapeHash(s: ActionStep): Int = when (s) {
        is ActionStep.ContinueConversation -> 11 * 31 + s.message.hashCode()
        is ActionStep.Custom -> 13 * 31 + s.name.hashCode()
        is ActionStep.Unknown -> 17
        is ActionStep.Run, is ActionStep.OpenUrl, is ActionStep.SetState, is ActionStep.Reset -> s.hashCode()
    }

    /** Identity wrapper for pair sets. */
    class Identity(val v: Any) {
        override fun equals(other: Any?): Boolean = other is Identity && other.v === v
        override fun hashCode(): Int = System.identityHashCode(v)
    }
}

/** What schema validation returns: a (possibly corrected) value, or [Invalid]. */
internal sealed interface Checked

/** lang-core validation.ts: INVALID, the value that fails its schema. Not a value. */
internal object Invalid : Checked

/**
 * The internal working value (plan §6.1 `Lowered`): what materialization produces and the internal
 * evaluator returns. One static form, [Lowered.Value]; an unevaluated expression, [Lowered.Expr]
 * (never wrapping [AstNode.Value]); and three dynamic containers, [LArr], [LObj] and [LElement]. The
 * one dynamic rule: `x !is Lowered.Value`. A value's or node's wrapper is created once and cached.
 */
internal sealed class Lowered : Checked {
    /** The one static form. */
    class Value(@JvmField val pv: OpenUIValue) : Lowered()

    /** An unevaluated expression (never an [AstNode.Value]). */
    class Expr(@JvmField val ast: AstNode) : Lowered()

    companion object {
        val NULL: Value = OpenUIValue.NULL.lw()
        val UNDEFINED: Value = OpenUIValue.UNDEFINED.lw()
    }
}

/** A dynamic array (an item is not static). */
internal class LArr(@JvmField val items: Array<Lowered>) : Lowered() {
    @JvmField val height: Int = 1 + Values.maxHeight(items)
}

/** A dynamic plain object, or a program `{steps: [...]}` literal (always dynamic, as lang-core evaluates it). */
internal class LObj(@JvmField val keys: Array<String>, @JvmField val values: Array<Lowered>) : Lowered() {
    @JvmField val height: Int = 1 + Values.maxHeight(values)
    fun indexOf(key: String): Int {
        for (i in keys.indices) if (keys[i] == key) return i
        return -1
    }
}

/** A dynamic element: a component whose props need evaluation (lang-core `hasDynamicProps: true`). */
internal class LElement(
    @JvmField val typeName: String,
    @JvmField val props: LObj,
    @JvmField val statementId: String?,
    @JvmField val componentId: String?,
    @JvmField val partial: Boolean,
) : Lowered() {
    @JvmField val height: Int = props.height
    fun withStatementId(id: String): LElement = if (statementId == id) this else LElement(typeName, props, id, componentId, partial)
}

/** The static value inside a lowered value, or null for a dynamic one. */
internal val Lowered.pv: OpenUIValue? get() = (this as? Lowered.Value)?.pv

/** Helpers over [Lowered] values. */
internal object Values {
    fun height(v: Lowered): Int = when (v) {
        is Lowered.Value -> v.pv.height
        is Lowered.Expr -> v.ast.height
        is LArr -> v.height
        is LObj -> v.height
        is LElement -> v.height
    }

    fun maxHeight(items: Array<Lowered>): Int {
        var h = 0
        for (v in items) { val x = height(v); if (x > h) h = x }
        return h
    }

    /** An array from lowered items: static when every item is. */
    fun array(items: Array<Lowered>): Lowered {
        val values = staticValues(items) ?: return LArr(items)
        return OpenUIArray(values, false).lw()
    }

    /** The static values of `items`, or null when one is dynamic. */
    fun staticValues(items: Array<Lowered>): Array<OpenUIValue>? {
        val out = arrayOfNulls<OpenUIValue>(items.size)
        for (i in items.indices) out[i] = (items[i] as? Lowered.Value ?: return null).pv
        return out.requireNoNulls()
    }

    fun array(items: List<Lowered>): Lowered = array(items.toTypedArray())

    /** A plain object from a builder of lowered values: static when every value is. */
    fun objectOf(keys: Array<String>, values: Array<Lowered>): Lowered {
        val static = staticValues(values) ?: return LObj(keys, values)
        return OpenUIObject(keys, static, false).lw()
    }

    fun isElement(v: Lowered): Boolean = v is LElement || (v is Lowered.Value && v.pv is OpenUIElement)

    /** An element's header and props, static or dynamic; null for anything else. */
    class ElementHead(@JvmField val typeName: String, @JvmField val statementId: String?, @JvmField val componentId: String?,
                      @JvmField val partial: Boolean, @JvmField val props: Lowered, @JvmField val static: OpenUIElement?)

    fun elementHead(v: Lowered): ElementHead? = when (v) {
        is LElement -> ElementHead(v.typeName, v.statementId, v.componentId, v.partial, v.props, null)
        is Lowered.Value -> (v.pv as? OpenUIElement)?.let { ElementHead(it.typeName, it.statementId, it.componentId, it.partial, it.props.lw(), it) }
        is Lowered.Expr, is LArr, is LObj -> null
    }
}

/** Insertion-ordered builder of an object of lowered values, with JS key order at [build]. */
internal class LoweredObjectBuilder(capacity: Int) : OrderedEntries<Lowered>(capacity) {
    private fun orderedValues(order: IntArray?): Array<Lowered> = if (order == null) values.toTypedArray() else Array(order.size) { values[order[it]] }

    /** A static [OpenUIObject] or an [LObj]. */
    fun build(): Lowered {
        val order = jsOrder()
        return Values.objectOf(orderedKeys(order), orderedValues(order))
    }

    /**
     * An element with these props: static ([OpenUIElement], `hasDynamicProps = staticIsDynamic`: true for an
     * evaluated element, false for a materialized one) when every prop is, else an [LElement].
     */
    fun buildElement(typeName: String, statementId: String?, componentId: String?, partial: Boolean, staticIsDynamic: Boolean = true): Lowered {
        val order = jsOrder()
        val k = orderedKeys(order)
        val v = orderedValues(order)
        val static = Values.staticValues(v) ?: return LElement(typeName, LObj(k, v), statementId, componentId, partial)
        return OpenUIElement(typeName, OpenUIObject(k, static, false), statementId, componentId, partial, staticIsDynamic).lw()
    }

    /** Always an [LObj] (a program `{steps}` literal). */
    fun buildDynamic(): LObj {
        val order = jsOrder()
        return LObj(orderedKeys(order), orderedValues(order))
    }
}
