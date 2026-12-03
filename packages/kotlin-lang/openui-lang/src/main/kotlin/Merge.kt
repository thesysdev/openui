package com.openui.lang

/**
 * lang-core parser/merge.ts: mergeStatements. Patch statements override existing ones by name, a
 * patch `name = null` deletes, and statements unreachable from the root are removed. Source and
 * patch are split separately, and each kept statement's raw text is closed with autoClose before
 * the statements are joined, so an unterminated statement never swallows the next one. A patch
 * statement that is incomplete (an unclosed string or bracket: a cut-off edit) is skipped, not
 * merged (lang-core merges it as written; differs on purpose).
 *
 * Reachability (independent requirement, spec §7) follows references from the root, including into
 * the default of a state the reached statements read; writing a state (`@Set($s, ...)`) does not read it.
 */
public fun mergeStatements(existing: String, patch: String, rootId: String = "root"): String = Merge.merge(existing, patch, rootId)

internal object Merge {
    private class Parsed(val id: String, val ast: AstNode, val raw: String, val tooDeep: Boolean)

    /** lang-core merge.ts: parseStatements, the parser's own split keeping each statement's source text. */
    private fun parseStatements(input: String): List<Parsed> {
        val out = ArrayList<Parsed>()
        for (stmt in Statements.split(Lexer.tokenize(input))) {
            val end = if (stmt.end < 0) input.length else stmt.end
            val raw = JsCoercion.trimEnd(input.substring(stmt.start, end))
            val parsed = ExpressionParser.parseExpression(stmt.tokens)
            out.add(Parsed(stmt.id, parsed.expr, raw, parsed.tooDeep))
        }
        return out
    }

    /** Statement names a node reaches: references, and the states it reads (not the targets it writes). */
    private fun collectRefs(node: AstNode, out: MutableSet<String>) {
        val written = java.util.Collections.newSetFromMap(java.util.IdentityHashMap<AstNode, Boolean>())
        Ast.walk(node) {
            if (it is AstNode.Ref) out.add(it.name)
            if (it is AstNode.RuntimeRef) out.add(it.name)
            if (it is AstNode.Comp && it.name == "Set" && it.argArray.isNotEmpty()) written.add(it.argArray[0])
            if (it is AstNode.StateRef && !written.contains(it)) out.add(it.name)
        }
    }

    /** lang-core merge.ts: gcUnreachable. State declarations are always kept. */
    private fun gcUnreachable(order: MutableList<String>, merged: MutableMap<String, String>, asts: Map<String, AstNode>, rootId: String) {
        if (!asts.containsKey(rootId)) return
        val reachable = HashSet<String>()
        val queue = ArrayList<String>()
        reachable.add(rootId)
        queue.add(rootId)
        while (queue.isNotEmpty()) {
            val id = queue.removeAt(queue.size - 1)
            val ast = asts[id] ?: continue
            val refs = LinkedHashSet<String>()
            collectRefs(ast, refs)
            for (ref in refs) if (!reachable.contains(ref) && asts.containsKey(ref)) { reachable.add(ref); queue.add(ref) }
        }
        for (id in order) if (id.startsWith("$")) reachable.add(id)
        var i = order.size - 1
        while (i >= 0) {
            if (!reachable.contains(order[i])) { merged.remove(order[i]); order.removeAt(i) }
            i--
        }
    }

    private fun closed(raw: String): String = Statements.autoClose(raw).text

    fun merge(existing: String, patch: String, rootId: String): String {
        val existingStmts = parseStatements(existing)
        val patchStmts = parseStatements(ParserPreprocess.stripFences(patch)).filter { !Statements.autoClose(it.raw).wasIncomplete }
        if (existingStmts.isEmpty()) return patchStmts.joinToString("\n") { closed(it.raw) }
        if (patchStmts.isEmpty()) return existing
        val merged = HashMap<String, String>()
        val asts = HashMap<String, AstNode>()
        val order = ArrayList<String>()
        for (s in existingStmts) {
            if (!merged.containsKey(s.id)) order.add(s.id)
            merged[s.id] = s.raw
            asts[s.id] = s.ast
        }
        for (s in patchStmts) {
            if (s.ast is AstNode.Null && !s.tooDeep) {
                merged.remove(s.id)
                asts.remove(s.id)
                order.remove(s.id)
                continue
            }
            if (!merged.containsKey(s.id)) order.add(s.id)
            merged[s.id] = s.raw
            asts[s.id] = s.ast
        }
        gcUnreachable(order, merged, asts, rootId)
        return order.filter { merged.containsKey(it) }.joinToString("\n") { closed(merged[it]!!) }
    }
}
