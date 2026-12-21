package com.openui.lang

/** Binary operators of `BinOp` (lang-core ast.ts `op` strings). */
@OpenUIInternalApi
public enum class BinaryOperator(internal val symbol: String) {
    Add("+"), Sub("-"), Mul("*"), Div("/"), Mod("%"), Eq("=="), Ne("!="),
    Gt(">"), Lt("<"), Ge(">="), Le("<="), And("&&"), Or("||"),
}

/** Unary operators of `UnaryOp`. */
@OpenUIInternalApi
public enum class UnaryOperator(internal val symbol: String) { Not("!"), Neg("-") }

/**
 * lang-core parser/ast.ts: ASTNode. Closed and immutable; nodes are built only by the library.
 * Each node records its height in budget units (a leaf is 0) and whether it is the shared result
 * of a statement (memoized by identity during evaluation).
 */
@OpenUIInternalApi
public sealed class AstNode {
    internal abstract val height: Int

    /** This node as a lowered value, created once: [AstNode.Value] is its static value, others an expression. */
    @JvmField internal var lowered: Lowered? = null
    internal fun lw(): Lowered = lowered ?: (if (this is Value) value.lw() else Lowered.Expr(this)).also { lowered = it }
    internal open val shared: Boolean get() = false

    /** A component, builtin, function or action call. `isFunctionCall` is lang-core's `fn` (an `@Name(...)` that is no builtin). */
    @OpenUIInternalApi
    public class Comp internal constructor(
        public val name: String,
        internal val argArray: Array<AstNode>,
        internal val mappedKeys: Array<String>?,
        internal val mappedValues: Array<AstNode>?,
        public val isFunctionCall: Boolean,
        componentId: String?,
        override val shared: Boolean,
    ) : AstNode() {
        /** Written once by the parser while the statement's AST is built, before it is shared. */
        @JvmField internal var cid: String? = componentId

        /** The component call's id: its statement's name, or `name.n` for the nth call inside it. */
        public val componentId: String? get() = cid
        public val args: List<AstNode> = ArrayView(argArray)
        override val height: Int = 1 + maxOf(maxHeight(argArray), if (mappedValues == null) -1 else maxHeight(mappedValues))
    }

    @OpenUIInternalApi
    public class Str internal constructor(public val value: String) : AstNode() {
        override val height: Int get() = 0
        internal val pv: OpenUIValue.Str = OpenUIValue.Str(value)
    }
    @OpenUIInternalApi
    public class Num internal constructor(public val value: Double) : AstNode() {
        override val height: Int get() = 0
        internal val pv: OpenUIValue.Num = OpenUIValue.Num(value)
    }
    @OpenUIInternalApi
    public class Bool internal constructor(public val value: Boolean) : AstNode() { override val height: Int get() = 0 }
    @OpenUIInternalApi
    public class Null internal constructor() : AstNode() { override val height: Int get() = 0 }

    @OpenUIInternalApi
    public class Arr internal constructor(internal val elArray: Array<AstNode>, override val shared: Boolean) : AstNode() {
        public val elements: List<AstNode> = ArrayView(elArray)
        override val height: Int = 1 + maxHeight(elArray)
    }

    @OpenUIInternalApi
    public class Obj internal constructor(internal val keyArray: Array<String>, internal val valueArray: Array<AstNode>, override val shared: Boolean) : AstNode() {
        public val keys: List<String> = ArrayView(keyArray)
        public val values: List<AstNode> = ArrayView(valueArray)
        override val height: Int = 1 + maxHeight(valueArray)
    }

    /** A reference to another statement. */
    @OpenUIInternalApi
    public class Ref internal constructor(public val name: String) : AstNode() { override val height: Int get() = 0 }
    /** A placeholder for an unresolvable reference. */
    @OpenUIInternalApi
    public class Ph internal constructor(public val name: String) : AstNode() { override val height: Int get() = 0 }
    /** A `$name` state read; `name` includes the `$`. */
    @OpenUIInternalApi
    public class StateRef internal constructor(public val name: String) : AstNode() { override val height: Int get() = 0 }
    /** A reference resolved at runtime: a Query result or a Mutation status. */
    @OpenUIInternalApi
    public class RuntimeRef internal constructor(public val name: String, public val refType: RefType) : AstNode() { override val height: Int get() = 0 }

    @OpenUIInternalApi
    public class BinOp internal constructor(public val op: BinaryOperator, public val left: AstNode, public val right: AstNode, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + maxOf(left.height, right.height)
    }

    @OpenUIInternalApi
    public class UnaryOp internal constructor(public val op: UnaryOperator, public val operand: AstNode, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + operand.height
    }

    @OpenUIInternalApi
    public class Ternary internal constructor(public val cond: AstNode, public val then: AstNode, public val otherwise: AstNode, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + maxOf(cond.height, maxOf(then.height, otherwise.height))
    }

    @OpenUIInternalApi
    public class Member internal constructor(public val obj: AstNode, public val field: String, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + obj.height
    }

    @OpenUIInternalApi
    public class Index internal constructor(public val obj: AstNode, public val index: AstNode, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + maxOf(obj.height, index.height)
    }

    /** `$target = value`. */
    @OpenUIInternalApi
    public class Assign internal constructor(public val target: String, public val value: AstNode, override val shared: Boolean) : AstNode() {
        override val height: Int = 1 + value.height
    }

    /**
     * A value substituted for an `@Each` loop variable (native: lang-core substitutes `toLiteralAST(item)`).
     * Evaluates to the value itself; AST height 0.
     */
    @OpenUIInternalApi
    public class Value internal constructor(public val value: OpenUIValue) : AstNode() { override val height: Int get() = 0 }

    internal companion object {
        val NULL: Null = Null()
        val EMPTY_ARGS: Array<AstNode> = emptyArray()

        fun maxHeight(nodes: Array<AstNode>): Int {
            var h = 0
            for (n in nodes) if (n.height > h) h = n.height
            return h
        }
    }
}

/** lang-core parser/ast.ts helpers. */
internal object Ast {
    /** The children of a node in lang-core walkAST order (args, then mappedProps values). */
    fun forEachChild(node: AstNode, out: ArrayList<AstNode>) {
        when (node) {
            is AstNode.Comp -> {
                for (a in node.argArray) out.add(a)
                val mv = node.mappedValues
                if (mv != null) for (v in mv) out.add(v)
            }
            is AstNode.Arr -> for (e in node.elArray) out.add(e)
            is AstNode.Obj -> for (v in node.valueArray) out.add(v)
            is AstNode.BinOp -> { out.add(node.left); out.add(node.right) }
            is AstNode.UnaryOp -> out.add(node.operand)
            is AstNode.Ternary -> { out.add(node.cond); out.add(node.then); out.add(node.otherwise) }
            is AstNode.Member -> out.add(node.obj)
            is AstNode.Index -> { out.add(node.obj); out.add(node.index) }
            is AstNode.Assign -> out.add(node.value)
            is AstNode.Str, is AstNode.Num, is AstNode.Bool, is AstNode.Null, is AstNode.Ref, is AstNode.Ph,
            is AstNode.StateRef, is AstNode.RuntimeRef, is AstNode.Value -> {}
        }
    }

    /**
     * lang-core ast.ts: walkAST, iterative and pre-order. A shared subtree (a DAG after lowering) is
     * visited once by identity: every user of the walk collects a set or a flag, so this is exact.
     */
    inline fun walk(root: AstNode, visit: (AstNode) -> Unit) {
        val stack = ArrayList<AstNode>()
        val seen = java.util.IdentityHashMap<AstNode, Boolean>()
        val children = ArrayList<AstNode>()
        stack.add(root)
        while (stack.isNotEmpty()) {
            val node = stack.removeAt(stack.size - 1)
            if (node.height > 0 && seen.put(node, true) != null) continue
            visit(node)
            children.clear()
            forEachChild(node, children)
            for (i in children.indices.reversed()) stack.add(children[i])
        }
    }

    /** lang-core ast.ts: literalValue. `{v}` for a literal tree, or null for a ref, call or expression. */
    fun literalValue(node: AstNode, depth: Int): OpenUIValue? = literalValue(node, depth, java.util.IdentityHashMap())

    /** Shared subtrees (a DAG from the statement memo) are read once per depth; the result shares them too. */
    private val NOT_LITERAL: OpenUIValue = OpenUIValue.Str("")

    private fun literalValue(node: AstNode, depth: Int, memo: java.util.IdentityHashMap<AstNode, HashMap<Int, OpenUIValue>>): OpenUIValue? {
        if (depth >= NESTING_LIMIT) return null
        return when (node) {
            is AstNode.Str -> OpenUIValue.Str(node.value)
            is AstNode.Num -> OpenUIValue.Num(node.value)
            is AstNode.Bool -> OpenUIValue.of(node.value)
            is AstNode.Null -> OpenUIValue.NULL
            is AstNode.Arr -> memoized(node, depth, memo) { literalArray(node, depth, memo) }
            is AstNode.Obj -> memoized(node, depth, memo) { literalObject(node, depth, memo) }
            is AstNode.Ref, is AstNode.Ph, is AstNode.StateRef, is AstNode.RuntimeRef, is AstNode.BinOp, is AstNode.UnaryOp,
            is AstNode.Ternary, is AstNode.Member, is AstNode.Index, is AstNode.Assign, is AstNode.Comp, is AstNode.Value -> null
        }
    }

    private inline fun memoized(node: AstNode, depth: Int, memo: java.util.IdentityHashMap<AstNode, HashMap<Int, OpenUIValue>>, compute: () -> OpenUIValue?): OpenUIValue? {
        val byDepth = memo[node] ?: HashMap<Int, OpenUIValue>(2).also { memo[node] = it }
        val hit = byDepth[depth]
        if (hit != null) return if (hit === NOT_LITERAL) null else hit
        val r = compute()
        byDepth[depth] = r ?: NOT_LITERAL
        return r
    }

    private fun literalArray(node: AstNode.Arr, depth: Int, memo: java.util.IdentityHashMap<AstNode, HashMap<Int, OpenUIValue>>): OpenUIValue? {
        val out = arrayOfNulls<OpenUIValue>(node.elArray.size)
        for (i in node.elArray.indices) out[i] = literalValue(node.elArray[i], depth + 1, memo) ?: return null
        return OpenUIArray(out.requireNoNulls(), false)
    }

    private fun literalObject(node: AstNode.Obj, depth: Int, memo: java.util.IdentityHashMap<AstNode, HashMap<Int, OpenUIValue>>): OpenUIValue? {
        val b = ObjectBuilder(node.keyArray.size)
        for (i in node.keyArray.indices) {
            val v = literalValue(node.valueArray[i], depth + 1, memo) ?: return null
            b.set(node.keyArray[i], v)
        }
        return b.build(false)
    }

    /**
     * lang-core ast.ts: toLiteralAST, used where validation replaced a literal argument. A container
     * becomes an [AstNode.Value] holding it (it evaluates to the same value without walking it, so a
     * shared literal DAG stays shared); scalars become their literal nodes.
     */
    fun toLiteralAst(value: OpenUIValue): AstNode = when (value) {
        is OpenUIValue.Null -> AstNode.NULL
        is OpenUIValue.Str -> AstNode.Str(value.value)
        is OpenUIValue.Num -> AstNode.Num(value.value)
        is OpenUIValue.Bool -> AstNode.Bool(value.value)
        is OpenUIArray, is OpenUIObject, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> AstNode.Value(value)
    }
}

/**
 * AST as plain data (lang-core's AST objects as JSON sees them): what an unevaluated expression left
 * in a returned value becomes, and the `valueAST`/`expr` of serialized steps and bindings.
 * Iterative post-order with an identity memo: a shared subtree becomes one shared value, and no
 * depth cap applies (the data's height is checked where it is attached, plan §8.6).
 */
internal object AstData {
    /** lang-core ast.ts: AST_KINDS. */
    private val AST_KINDS: Set<String> = hashSetOf("Comp", "Ref", "StateRef", "RuntimeRef", "BinOp", "UnaryOp", "Ternary",
        "Member", "Index", "Assign", "Str", "Num", "Bool", "Null", "Arr", "Obj", "Ph")

    /**
     * lang-core ast.ts: isASTNode on a value: a program-built object whose own `k` names an AST kind.
     * Host data never is (inert).
     */
    fun isAstData(v: Lowered): Boolean {
        return when (v) {
            is LObj -> { val i = v.indexOf("k"); val k = if (i < 0) null else v.values[i].pv; k is OpenUIValue.Str && AST_KINDS.contains(k.value) }
            is Lowered.Value -> (v.pv as? OpenUIObject)?.isAstNode == true
            is Lowered.Expr, is LArr, is LElement -> false
        }
    }

    fun isAstKind(k: String): Boolean = AST_KINDS.contains(k)

    private val UNDEFINED_NODE: AstNode = AstNode.Value(OpenUIValue.UNDEFINED)

    /**
     * AST data read as a node, as lang-core's evaluator reads such an object (evaluate-prop.ts:63-90):
     * fields of the wrong type read as JS reads them (a missing child or a non-node evaluates to
     * undefined; an unknown operator to null). Program data, so its height is within the budget.
     */
    fun fromData(v: Lowered, depth: Int): AstNode {
        if (depth >= NESTING_LIMIT || !isAstData(v)) return UNDEFINED_NODE
        fun get(key: String): Lowered? = OwnProperties.get(v, key)
        fun name(key: String): String { val x = get(key); return if (x == null) "undefined" else JsCoercion.toJsString(x) }
        fun child(key: String): AstNode = fromData(get(key) ?: Lowered.UNDEFINED, depth + 1)
        fun list(key: String): Array<AstNode> {
            val a = get(key) ?: return AstNode.EMPTY_ARGS
            if (!JsCoercion.isArray(a)) return AstNode.EMPTY_ARGS
            return Array(JsCoercion.arrayLength(a)) { fromData(JsCoercion.arrayItem(a, it), depth + 1) }
        }
        fun literal(): AstNode { val x = get("v") ?: return UNDEFINED_NODE; return AstNode.Value(Evaluator.finalize(x, depth + 1)) }
        return when ((get("k")?.pv as? OpenUIValue.Str)?.value) {
            "Str", "Num", "Bool" -> literal()
            "Null" -> AstNode.NULL
            "Ph" -> AstNode.Ph(name("n"))
            "Ref" -> AstNode.Ref(name("n"))
            "StateRef" -> AstNode.StateRef(name("n"))
            "RuntimeRef" -> AstNode.RuntimeRef(name("n"), if ((get("refType")?.pv as? OpenUIValue.Str)?.value == "mutation") RefType.Mutation else RefType.Query)
            "Arr" -> AstNode.Arr(list("els"), false)
            "Obj" -> {
                val e = get("entries")
                val n = if (e != null && JsCoercion.isArray(e)) JsCoercion.arrayLength(e) else 0
                val keys = Array(n) { "" }
                val values = Array<AstNode>(n) { AstNode.NULL }
                for (i in 0 until n) {
                    val pair = JsCoercion.arrayItem(e!!, i)
                    val isPair = JsCoercion.isArray(pair)
                    val k = if (isPair && JsCoercion.arrayLength(pair) > 0) JsCoercion.arrayItem(pair, 0) else Lowered.UNDEFINED
                    keys[i] = JsCoercion.toJsString(k)
                    values[i] = fromData(if (isPair && JsCoercion.arrayLength(pair) > 1) JsCoercion.arrayItem(pair, 1) else Lowered.UNDEFINED, depth + 1)
                }
                AstNode.Obj(keys, values, false)
            }
            "Comp" -> {
                val m = get("mappedProps")
                var mk: Array<String>? = null
                var mv: Array<AstNode>? = null
                if (m != null && (m is LObj || m.pv is OpenUIObject)) {
                    val ks = OwnProperties.keys(m)
                    mk = ks.toTypedArray()
                    mv = Array(ks.size) { fromData(OwnProperties.get(m, ks[it])!!, depth + 1) }
                }
                val cid = get("componentId")?.pv as? OpenUIValue.Str
                AstNode.Comp(name("name"), list("args"), mk, mv, JsCoercion.truthy(get("fn") ?: Lowered.UNDEFINED), cid?.value, false)
            }
            "BinOp" -> {
                val op = name("op")
                val o = BinaryOperator.values().firstOrNull { it.symbol == op } ?: return AstNode.NULL
                AstNode.BinOp(o, child("left"), child("right"), false)
            }
            "UnaryOp" -> {
                val op = name("op")
                val o = UnaryOperator.values().firstOrNull { it.symbol == op } ?: return AstNode.NULL
                AstNode.UnaryOp(o, child("operand"), false)
            }
            "Ternary" -> AstNode.Ternary(child("cond"), child("then"), child("else"), false)
            "Member" -> AstNode.Member(child("obj"), name("field"), false)
            "Index" -> AstNode.Index(child("obj"), child("index"), false)
            "Assign" -> AstNode.Assign(name("target"), child("value"), false)
            else -> UNDEFINED_NODE
        }
    }

    fun toData(root: AstNode): OpenUIValue {
        if (root is AstNode.Value) return root.value
        val done = java.util.IdentityHashMap<AstNode, OpenUIValue>()
        val stack = ArrayList<AstNode>()
        val children = ArrayList<AstNode>()
        stack.add(root)
        while (stack.isNotEmpty()) {
            val node = stack[stack.size - 1]
            if (done.containsKey(node)) { stack.removeAt(stack.size - 1); continue }
            children.clear()
            Ast.forEachChild(node, children)
            var pending = false
            for (c in children) if (!done.containsKey(c)) { stack.add(c); pending = true }
            if (pending) continue
            stack.removeAt(stack.size - 1)
            done[node] = build(node, done)
        }
        return done[root]!!
    }

    private fun s(v: String): OpenUIValue = OpenUIValue.Str(v)

    private fun list(nodes: Array<AstNode>, done: Map<AstNode, OpenUIValue>): OpenUIArray =
        OpenUIArray(Array(nodes.size) { done[nodes[it]]!! }, false)

    /** One node's data from its children's data. */
    private fun build(node: AstNode, d: Map<AstNode, OpenUIValue>): OpenUIValue {
        val b = ObjectBuilder(4)
        when (node) {
            is AstNode.Comp -> {
                b.set("k", s("Comp")); b.set("name", s(node.name)); b.set("args", list(node.argArray, d))
                if (node.isFunctionCall) b.set("fn", OpenUIValue.of(true))
                val cid = node.componentId
                if (cid != null) b.set("componentId", s(cid))
                val mk = node.mappedKeys
                val mv = node.mappedValues
                if (mk != null && mv != null) {
                    val m = ObjectBuilder(mk.size)
                    for (i in mk.indices) m.set(mk[i], d[mv[i]]!!)
                    b.set("mappedProps", m.build(false))
                }
            }
            is AstNode.Str -> { b.set("k", s("Str")); b.set("v", s(node.value)) }
            is AstNode.Num -> { b.set("k", s("Num")); b.set("v", OpenUIValue.Num(node.value)) }
            is AstNode.Bool -> { b.set("k", s("Bool")); b.set("v", OpenUIValue.of(node.value)) }
            is AstNode.Null -> b.set("k", s("Null"))
            is AstNode.Arr -> { b.set("k", s("Arr")); b.set("els", list(node.elArray, d)) }
            is AstNode.Obj -> {
                b.set("k", s("Obj"))
                b.set("entries", OpenUIArray(Array(node.keyArray.size) {
                    OpenUIArray(arrayOf(s(node.keyArray[it]), d[node.valueArray[it]]!!), false)
                }, false))
            }
            is AstNode.Ref -> { b.set("k", s("Ref")); b.set("n", s(node.name)) }
            is AstNode.Ph -> { b.set("k", s("Ph")); b.set("n", s(node.name)) }
            is AstNode.StateRef -> { b.set("k", s("StateRef")); b.set("n", s(node.name)) }
            is AstNode.RuntimeRef -> {
                b.set("k", s("RuntimeRef")); b.set("n", s(node.name))
                b.set("refType", s(if (node.refType == RefType.Query) "query" else "mutation"))
            }
            is AstNode.BinOp -> { b.set("k", s("BinOp")); b.set("op", s(node.op.symbol)); b.set("left", d[node.left]!!); b.set("right", d[node.right]!!) }
            is AstNode.UnaryOp -> { b.set("k", s("UnaryOp")); b.set("op", s(node.op.symbol)); b.set("operand", d[node.operand]!!) }
            is AstNode.Ternary -> { b.set("k", s("Ternary")); b.set("cond", d[node.cond]!!); b.set("then", d[node.then]!!); b.set("else", d[node.otherwise]!!) }
            is AstNode.Member -> { b.set("k", s("Member")); b.set("obj", d[node.obj]!!); b.set("field", s(node.field)) }
            is AstNode.Index -> { b.set("k", s("Index")); b.set("obj", d[node.obj]!!); b.set("index", d[node.index]!!) }
            is AstNode.Assign -> { b.set("k", s("Assign")); b.set("target", s(node.target)); b.set("value", d[node.value]!!) }
            is AstNode.Value -> return node.value
        }
        return b.build(false)
    }
}
