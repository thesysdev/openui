// lang-core parser/merge.ts: mergeStatements, parseStatements, collectRefs, gcUnreachable.

private struct MergeStatement { let id: String; let ast: ASTNode; let raw: [UInt16] }

/// lang-core merge.ts: parseStatements (split with the parser's own `split`, keeping each statement's
/// text). The text is read as written (no automatic closing), after fences and comments are removed.
private func parseStatements(_ input: [UInt16]) -> [MergeStatement] {
    let prepared = preprocess(input)
    return split(tokenize(prepared)).map { raw in
        return MergeStatement(id: raw.id, ast: parseExpression(raw.tokens, statementId: nil).node,
                              raw: Array(trimEndJS(prepared[raw.start..<raw.end])))
    }
}

/// lang-core merge.ts: collectRefs, plus `$state` reads (reachability continues into the default of
/// a state the program reads; deviation 7 in Provenance.swift, where lang-core drops such defaults).
private func collectRefs(_ node: ASTNode, into out: inout Set<String>) {
    node.walk { n in
        switch n.kind {
        case .ref(let name), .runtimeRef(let name, _), .stateRef(let name): out.insert(name)
        default: break
        }
    }
}

/// lang-core merge.ts: mergeStatements. Patch statements replace statements of the same name or are
/// added; `name = null` deletes one. Source and patch are read separately, so an unterminated patch
/// statement cannot swallow later source statements. A patch statement left incomplete (an unclosed
/// string or bracket at the end of a cut-off patch) is skipped (native; lang-core merges it as
/// written). With a root, statements it cannot reach are dropped; every `$state` declaration is kept.
public func mergeStatements(_ existing: LangText, _ patch: LangText, rootId: String = "root") -> LangText {
    let old = parseStatements(existing.utf16)
    let updates = parseStatements(patch.utf16).filter { !autoClose($0.raw).wasIncomplete }
    if old.isEmpty { return LangText(utf16: joinLines(updates.map { $0.raw })) }
    if updates.isEmpty { return existing }
    var order: [String] = []
    var merged: [String: MergeStatement] = [:]
    for s in old {
        if merged[s.id] == nil { order.append(s.id) }
        merged[s.id] = s
    }
    for s in updates {
        if case .null = s.ast.kind {
            merged[s.id] = nil
            order.removeAll { $0 == s.id }
            continue
        }
        if merged[s.id] == nil { order.append(s.id) }
        merged[s.id] = s
    }
    // gcUnreachable
    if merged[rootId] != nil {
        var reachable: Set<String> = [rootId], work = [rootId]
        while let id = work.popLast() {
            guard let s = merged[id] else { continue }
            var refs = Set<String>()
            collectRefs(s.ast, into: &refs)
            for r in refs where merged[r] != nil && reachable.insert(r).inserted { work.append(r) }
        }
        order = order.filter { reachable.contains($0) || $0.hasPrefix("$") }
    }
    return LangText(utf16: joinLines(order.compactMap { merged[$0]?.raw }))
}
