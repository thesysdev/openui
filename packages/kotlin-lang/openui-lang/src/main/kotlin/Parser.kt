package com.openui.lang

/** lang-core ast.ts: Statement, classified at parse time. `tooDeep`: its expression was cut at the budget. */
internal class Statement(
    @JvmField val kind: Kind,
    @JvmField val id: String,
    @JvmField val expr: AstNode,
    @JvmField val tooDeep: Boolean,
) {
    enum class Kind { Value, State, Query, Mutation }

    val callArgs: Array<AstNode> get() = (expr as AstNode.Comp).argArray
}

/** A `$name` at the very end of streamed text, which may still be growing (`$d` of `$dishes`). */
internal class PartialRef(@JvmField val name: String, @JvmField val stmts: Set<Statement>)

/**
 * A built parse result: lang-core ParseResult, with the lowered root kept internal (the public
 * [ParseResult] evaluates it). Immutable.
 */
internal class Program(
    @JvmField val library: Library,
    @JvmField val root: Lowered?,
    @JvmField val rootExpression: AstNode?,
    @JvmField val meta: Meta,
    @JvmField val stateDeclarations: OpenUIObject,
    @JvmField val queryStatements: List<QueryStatementInfo>,
    @JvmField val mutationStatements: List<MutationStatementInfo>,
) {
    val queryById: Map<String, QueryStatementInfo> = LinkedHashMap<String, QueryStatementInfo>().also { m ->
        for (q in queryStatements) if (!m.containsKey(q.statementId)) m[q.statementId] = q
    }
    val mutationIds: Set<String> = mutationStatements.mapTo(HashSet()) { it.statementId }

    companion object {
        fun empty(library: Library, incomplete: Boolean): Program =
            Program(library, null, null, Meta(incomplete, emptyList(), emptyList(), 0, emptyList()), OpenUIObject.Empty, emptyList(), emptyList())
    }
}

/** lang-core parser/parser.ts: parse, buildResult, extractStatements, classifyStatement, pickEntry, stateDefault. */
internal object Parser {
    /** lang-core parser.ts: classifyStatement. */
    fun classify(raw: RawStmt, expr: AstNode, tooDeep: Boolean): Statement {
        if (expr is AstNode.Comp && expr.name == "Query") return Statement(Statement.Kind.Query, raw.id, expr, tooDeep)
        if (expr is AstNode.Comp && expr.name == "Mutation") return Statement(Statement.Kind.Mutation, raw.id, expr, tooDeep)
        if (raw.idKind == TokenKind.StateVar) return Statement(Statement.Kind.State, raw.id, expr, tooDeep)
        return Statement(Statement.Kind.Value, raw.id, expr, tooDeep)
    }

    /** lang-core parser.ts: isComponentCall. */
    fun isComponentCall(node: AstNode?): Boolean =
        node is AstNode.Comp && !node.isFunctionCall && !Builtins.isBuiltin(node.name) && !Builtins.isReservedCall(node.name)

    /**
     * Parse one split statement and stamp its component ids (lang-core buildResult stamps each
     * statement expression once: its own call gets the statement's name, the nth inner one `name.n`).
     */
    fun parseStatement(raw: RawStmt): Statement {
        val parsed = ExpressionParser.parseExpression(raw.tokens)
        val expr = parsed.expr
        var n = 0
        Ast.walk(expr) { node -> if (isComponentCall(node)) (node as AstNode.Comp).cid = if (node === expr) raw.id else "${raw.id}.${n++}" }
        return classify(raw, expr, parsed.tooDeep)
    }

    /** lang-core parser.ts: collectQueryDeps, StateRef names in first-seen order. */
    fun collectQueryDeps(node: AstNode?): List<String> {
        if (node == null) return emptyList()
        val refs = LinkedHashSet<String>()
        Ast.walk(node) { if (it is AstNode.StateRef) refs.add(it.name) }
        return ArrayList(refs)
    }

    private fun collectQueryReads(nodes: List<AstNode?>): List<String> {
        val reads = LinkedHashSet<String>()
        for (node in nodes) if (node != null) Ast.walk(node) { if (it is AstNode.RuntimeRef && it.refType == RefType.Query) reads.add(it.name) }
        return ArrayList(reads)
    }

    /** lang-core parser.ts: findQueryCycles (iterative DFS with an explicit stack). */
    private fun findQueryCycles(queries: List<QueryStatementInfo>): List<List<String>> {
        val order = HashMap<String, Int>()
        val reads = HashMap<String, List<String>>()
        for ((i, q) in queries.withIndex()) { order[q.statementId] = i; reads[q.statementId] = q.waitFor ?: emptyList() }
        val done = HashSet<String>()
        val path = ArrayList<String>()
        val next = IntArrayList()
        val cycles = ArrayList<List<String>>()
        for (q in queries) {
            if (done.contains(q.statementId)) continue
            path.add(q.statementId); next.add(0)
            while (path.isNotEmpty()) {
                val top = path.size - 1
                val id = path[top]
                val deps = reads[id]!!
                val i = next[top]
                if (i >= deps.size) { path.removeAt(top); next.removeLast(); done.add(id); continue }
                next[top] = i + 1
                val dep = deps[i]
                val at = path.indexOf(dep)
                if (at >= 0) cycles.add(path.subList(at, path.size).sortedBy { order[it]!! })
                else if (reads.containsKey(dep) && !done.contains(dep)) { path.add(dep); next.add(0) }
            }
        }
        return cycles
    }

    /** True when every call in the expression is a built-in function such as @Count or @Round. */
    private fun onlyBuiltinFunctions(node: AstNode): Boolean {
        var ok = true
        Ast.walk(node) { if (it is AstNode.Comp && !Builtins.isBuiltinFunction(it.name)) ok = false }
        return ok
    }

    /**
     * lang-core parser.ts: stateDefault. Evaluated once with the defaults declared above (query results
     * read null); a default calling a library function or action is null. Each AST default evaluates in a
     * fresh scratch; all defaults of one parse share one [budget] (past it a default is null and
     * `onBudget` reports once). Program data shaped like AST stays data. Memoized by (container, depth).
     */
    private class StateDefaults(val library: Library, val declared: Map<String, OpenUIValue>, val budget: EvaluationBudget,
                                val onLimit: () -> Unit, val onBudget: (String) -> Unit) {
        val memo = java.util.IdentityHashMap<Any, HashMap<Int, OpenUIValue>>()

        fun value(v: Lowered, depth: Int): OpenUIValue {
            when (v) {
                is Lowered.Value -> { val p = v.pv; if (p !is OpenUIArray && p !is OpenUIObject) return p }
                is Lowered.Expr -> return part(v, depth)
                is LArr, is LObj, is LElement -> {}
            }
            val key: Any = v.pv ?: v
            val byDepth = memo.getOrPut(key) { HashMap(2) }
            byDepth[depth]?.let { return it }
            val r = part(v, depth)
            byDepth[depth] = r
            return r
        }

        private fun part(v: Lowered, depth: Int): OpenUIValue {
            if (depth >= NESTING_LIMIT) { onLimit(); return OpenUIValue.NULL }
            return when (v) {
                is Lowered.Expr -> {
                    if (!onlyBuiltinFunctions(v.ast)) return OpenUIValue.NULL
                    val s = EvalScratch(library, null, null, declared, null, budget)
                    val r = try { Evaluator.evaluate(v.ast, false, s.root, depth, s) } catch (e: SizeLimitExceeded) {
                        if (e is EvaluationBudgetExceeded && budget.reports(e)) onBudget(e.message!!)
                        Lowered.NULL
                    }
                    if (s.limitHits > 0) onLimit()
                    Evaluator.finalize(r, depth)
                }
                is LArr -> array(v, null, depth)
                is LObj -> obj(v, null, depth)
                is LElement -> Evaluator.finalize(v, depth)
                is Lowered.Value -> when (val p = v.pv) {
                    is OpenUIArray -> array(v, p, depth)
                    is OpenUIObject -> obj(v, p, depth)
                    is OpenUIValue.Null, is OpenUIValue.Bool, is OpenUIValue.Num, is OpenUIValue.Str, is OpenUIElement, is OpenUIActionPlanValue, is ReactiveAssign -> p
                }
            }
        }

        /** Each item's default; a static array that did not change is kept as is. */
        private fun array(v: Lowered, static: OpenUIArray?, depth: Int): OpenUIValue {
            val n = JsCoercion.arrayLength(v)
            var changed = static == null
            val items = Array(n) {
                val item = JsCoercion.arrayItem(v, it)
                val next = value(item, depth + 1)
                if (next !== item.pv) changed = true
                next
            }
            return if (changed || static == null) OpenUIArray(items, false) else static
        }

        private fun obj(v: Lowered, static: OpenUIObject?, depth: Int): OpenUIValue {
            val keys = OwnProperties.keys(v)
            var changed = static == null
            val values = Array(keys.size) {
                val item = OwnProperties.get(v, keys[it])!!
                val next = value(item, depth + 1)
                if (next !== item.pv) changed = true
                next
            }
            return if (changed || static == null) OpenUIObject(keys.toTypedArray(), values, false) else static
        }
    }

    private class Extracted(
        val state: LinkedHashMap<String, OpenUIValue>,
        val queries: List<QueryStatementInfo>,
        val mutations: List<MutationStatementInfo>,
    )

    private fun materializeArgs(stmt: Statement, ctx: MaterializeCtx): Array<AstNode> {
        val prev = ctx.currentStatementId
        ctx.currentStatementId = stmt.id
        val out = Array(stmt.callArgs.size) { Materialize.materializeExpr(stmt.callArgs[it], ctx, emptySet(), 0) }
        ctx.currentStatementId = prev
        return out
    }

    /** lang-core parser.ts: extractStatements. */
    private fun extractStatements(stmts: Collection<Statement>, ctx: MaterializeCtx, partialRef: PartialRef?, library: Library): Extracted {
        val state = LinkedHashMap<String, OpenUIValue>()
        val defaultsBudget = EvaluationBudget()
        val queries = ArrayList<QueryStatementInfo>()
        val mutations = ArrayList<MutationStatementInfo>()
        for (stmt in stmts) {
            when (stmt.kind) {
                Statement.Kind.State -> {
                    ctx.ownStatementId = stmt.id
                    val source = Materialize.materializeValue(stmt.expr, ctx, 0, null)
                    ctx.ownStatementId = null
                    val sid = stmt.id
                    val defaults = StateDefaults(library, state, defaultsBudget, { ctx.depthFailure(sid) }) {
                        ctx.errors.add(OpenUIError(OpenUIErrorSource.Parser, OpenUIErrorCode.SizeLimit, it, sid))
                    }
                    state[stmt.id] = defaults.value(source, 0)
                }
                Statement.Kind.Query -> {
                    val a = materializeArgs(stmt, ctx)
                    val deps = collectQueryDeps(a.getOrNull(1))
                    val waitFor = collectQueryReads(listOf(a.getOrNull(0), a.getOrNull(1)))
                    queries.add(QueryStatementInfo(stmt.id, a.getOrNull(0), a.getOrNull(1), a.getOrNull(2), a.getOrNull(3),
                        if (deps.isNotEmpty()) deps else null, if (waitFor.isNotEmpty()) waitFor else null, true))
                }
                Statement.Kind.Mutation -> {
                    val a = materializeArgs(stmt, ctx)
                    mutations.add(MutationStatementInfo(stmt.id, a.getOrNull(0), a.getOrNull(1)))
                }
                Statement.Kind.Value -> {}
            }
        }
        for (cycle in findQueryCycles(queries)) {
            val prev = ctx.currentStatementId
            ctx.currentStatementId = cycle[0]
            SchemaValidation.queryCycle(ctx, cycle)
            ctx.currentStatementId = prev
        }
        for (stmt in stmts) {
            val nodes: Array<AstNode> = when (stmt.kind) {
                Statement.Kind.State, Statement.Kind.Value -> arrayOf(stmt.expr)
                Statement.Kind.Query, Statement.Kind.Mutation -> stmt.callArgs
            }
            for (node in nodes) for (dep in collectQueryDeps(node)) {
                if (partialRef != null && dep == partialRef.name && partialRef.stmts.contains(stmt)) continue
                if (!state.containsKey(dep)) state[dep] = OpenUIValue.NULL
            }
        }
        return Extracted(state, queries, mutations)
    }

    private class Entry(val id: String, val fallback: Boolean)

    /** lang-core parser.ts: pickEntry. `root`, else the first statement that calls the root component. */
    private fun pickEntry(stmtMap: Map<String, Statement>, rootName: String?): Entry? {
        if (stmtMap.containsKey("root")) return Entry("root", false)
        for (stmt in stmtMap.values) {
            if (stmt.kind == Statement.Kind.Value && isComponentCall(stmt.expr) && (stmt.expr as AstNode.Comp).name == rootName) return Entry(stmt.id, true)
        }
        return null
    }

    /** lang-core parser.ts: resolvesToComponentCall. */
    private fun resolvesToComponentCall(start: AstNode?, syms: Map<String, AstNode>): Boolean {
        var node = start
        val seen = HashSet<String>()
        while (node is AstNode.Ref && !seen.contains(node.name)) { seen.add(node.name); node = syms[node.name] }
        return isComponentCall(node)
    }

    /** lang-core parser.ts: containsComponent. */
    private fun containsComponent(node: AstNode): Boolean {
        var found = false
        Ast.walk(node) { if (!found && isComponentCall(it)) found = true }
        return found
    }

    /** lang-core parser.ts: buildResult. `stmtMap` is in first-insertion order (JS Map.set). */
    fun buildResult(stmtMap: LinkedHashMap<String, Statement>, wasIncomplete: Boolean, stmtCount: Int, library: Library, partialRef: PartialRef?): Program {
        val entry = pickEntry(stmtMap, library.rootName)
        val syms = HashMap<String, AstNode>()
        for ((id, stmt) in stmtMap) syms[id] = stmt.expr
        val unreached = LinkedHashSet<String>()
        for ((id, stmt) in stmtMap) if (id != entry?.id && stmt.kind == Statement.Kind.Value) unreached.add(id)
        val ctx = MaterializeCtx(syms, library.paramMap, wasIncomplete, unreached, library.enrich)
        ctx.currentStatementId = entry?.id
        for (stmt in stmtMap.values) if (stmt.tooDeep) ctx.depthFailure(stmt.id)
        var root: Lowered? = null
        var rootExpression: AstNode? = null
        if (entry != null) {
            val m = Materialize.materializeValue(syms[entry.id]!!, ctx, 0, entry.id)
            when (m) {
                is LElement -> root = m.withStatementId(entry.id)
                is Lowered.Value -> { val el = m.pv as? OpenUIElement; if (el != null) root = el.withStatementId(entry.id).lw() }
                is Lowered.Expr -> if (containsComponent(m.ast)) rootExpression = m.ast
                is LArr, is LObj -> {}
            }
        }
        val extracted = extractStatements(stmtMap.values, ctx, partialRef, library)
        ctx.currentStatementId = entry?.id
        val component = library.rootName ?: ""
        if (entry == null) SchemaValidation.noRoot(ctx, component, "missing")
        else if (root == null && rootExpression == null && !resolvesToComponentCall(syms[entry.id], syms)) SchemaValidation.noRoot(ctx, component, "not-component")
        else if (entry.fallback) SchemaValidation.noRoot(ctx, component, if (root != null) "fallback" else "missing")
        val orphaned = if (entry != null) ArrayList(unreached) else emptyList<String>()
        val stateObj = ObjectBuilder(extracted.state.size)
        for ((k, v) in extracted.state) stateObj.set(k, v)
        return Program(library, root, rootExpression, Meta(wasIncomplete, ArrayList(LinkedHashSet(ctx.unres)), orphaned, stmtCount, ctx.errors),
            stateObj.build(false), extracted.queries, extracted.mutations)
    }

    /** lang-core parser.ts: parse, over already preprocessed text. */
    fun parseCleaned(trimmed: String, library: Library): Program {
        if (trimmed.isEmpty()) return Program.empty(library, true)
        val closed = Statements.autoClose(trimmed)
        val stmts = Statements.split(Lexer.tokenize(closed.text))
        if (stmts.isEmpty()) return Program.empty(library, closed.wasIncomplete)
        val map = LinkedHashMap<String, Statement>()
        for (s in stmts) map[s.id] = parseStatement(s)
        return buildResult(map, closed.wasIncomplete, map.size, library, null)
    }

    /** lang-core createParser(schema).parse. */
    fun parse(input: String, library: Library): ParseResult {
        val cleaned = ParserPreprocess.preprocess(input)
        return ParseResult(library) { parseCleaned(cleaned, library) }
    }
}
