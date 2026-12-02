// lang-core parser/serialize.ts: jsonToOpenUI, serializeASTNode, with one deviation (8 in
// Provenance.swift): lang-core serializes the evaluated tree, which inlines state defaults, drops custom
// actions and quotes keys inconsistently (it fails the property/roundtrip/* checks); this serializes the
// program's statements instead, so a reparse gives the same tree, state and state identity.

extension ParseResult {
    /// lang-core serialize.ts `jsonToOpenUI`: the program as OpenUI Lang source, one statement per
    /// line. Every operator is grouped and object keys are JSON-quoted, so the text parses back to the
    /// same statements. Nil when there are no statements.
    public func serialize() -> LangText? {
        guard !program.isEmpty else { return nil }
        let lines = program.map { s -> String in
            // A pending statement the stream has not parsed yet is parsed here, as the batch parser would.
            let expr = s.deferred ? (split(tokenize(autoClose(Array(trimJS(s.raw[...]))).text)).first.map { parseExpression($0.tokens, statementId: s.id).node } ?? .null) : s.expr
            return s.id + " = " + serializeASTNode(expr)
        }
        return LangText(lines.joined(separator: "\n"))
    }
}

/// A name the lexer reads back as one identifier token after `.` (otherwise the field is quoted).
private func isIdentifier(_ s: String) -> Bool {
    let u = Array(s.utf16)
    guard let first = u.first, isAlphaUnit(first) else { return false }
    return u.allSatisfy(isWordUnit) && !["true", "false", "null"].contains(s)
}

/// lang-core serialize.ts: serializeASTNode, iterative.
func serializeASTNode(_ root: ASTNode) -> String {
    enum Piece { case node(ASTNode), text(String) }
    var out = ""
    var work: [Piece] = [.node(root)]
    func list(_ nodes: [ASTNode]) -> [Piece] {
        var pieces: [Piece] = []
        for (i, n) in nodes.enumerated() { if i > 0 { pieces.append(.text(", ")) }; pieces.append(.node(n)) }
        return pieces
    }
    while let piece = work.popLast() {
        guard case .node(let n) = piece else { if case .text(let t) = piece { out += t }; continue }
        var pieces: [Piece]
        switch n.kind {
        case .null, .ph: pieces = [.text("null")]
        case .num(let x):
            if x == .infinity { pieces = [.text("1e999")] }
            else if x == -.infinity { pieces = [.text("(-1e999)")] }
            else if x.isNaN { pieces = [.text("(1e999 - 1e999)")] }
            else { pieces = [.text(jsNumberString(x))] }
        case .str(let s): pieces = [.text(PropValue.text(s).json().string)]
        case .bool(let b): pieces = [.text(b ? "true" : "false")]
        case .value(let v): pieces = [.text(v.json().string)]
        case .ref(let name), .stateRef(let name), .runtimeRef(let name, _): pieces = [.text(name)]
        case .arr(let els): pieces = [.text("[")] + list(els) + [.text("]")]
        case .obj(let entries):
            pieces = [.text("{")]
            for (i, (k, v)) in entries.enumerated() {
                pieces.append(.text((i > 0 ? ", " : "") + jsonQuoted(k) + ": "))
                pieces.append(.node(v))
            }
            pieces.append(.text("}"))
        case .comp(let c):
            let prefix = c.isFunctionCall || (isBuiltin(c.name) && c.name != "Action") ? "@" : ""
            pieces = [.text(prefix + c.name + "(")] + list(c.args) + [.text(")")]
        case .binOp(let op, let l, let r): pieces = [.text("("), .node(l), .text(" \(op) "), .node(r), .text(")")]
        case .unaryOp(let op, let o): pieces = [.text("(" + op), .node(o), .text(")")]
        case .ternary(let c, let t, let e): pieces = [.text("("), .node(c), .text(" ? "), .node(t), .text(" : "), .node(e), .text(")")]
        case .member(let o, let f): pieces = [.text("("), .node(o), .text(")." + (isIdentifier(f) ? f : jsonQuoted(f)))]
        case .index(let o, let i): pieces = [.text("("), .node(o), .text(")["), .node(i), .text("]")]
        case .assign(let t, let v): pieces = [.text("(" + t + " = "), .node(v), .text(")")]
        }
        work.append(contentsOf: pieces.reversed())
    }
    return out
}
