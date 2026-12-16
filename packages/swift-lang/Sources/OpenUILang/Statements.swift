// lang-core parser/statements.ts: autoClose, split (RawStmt).

/// lang-core statements.ts `RawStmt`.
struct RawStmt {
    let id: String
    let idTokenKind: TokenKind
    let tokens: ArraySlice<Token>
    /// Source offsets: `start` at the identifier, `end` at the newline (or end of input) closing it.
    let start: Int
    let end: Int
    /// No newline token follows: the statement runs to the end of the text.
    let atEnd: Bool
}

/// lang-core statements.ts: autoClose. Closes an unterminated string and open brackets.
func autoClose(_ input: [UInt16]) -> (text: [UInt16], wasIncomplete: Bool) {
    var stack: [UInt16] = []
    var quote: UInt16 = 0
    var esc = false
    for c in input {
        if esc { esc = false; continue }
        if c == 92 && quote != 0 { esc = true; continue }
        if quote != 0 { if c == quote { quote = 0 }; continue }
        if c == 34 || c == 39 { quote = c; continue }
        if c == 40 || c == 91 || c == 123 { stack.append(c) }
        else if (c == 41 && stack.last == 40) || (c == 93 && stack.last == 91) || (c == 125 && stack.last == 123) { stack.removeLast() }
    }
    let incomplete = quote != 0 || !stack.isEmpty
    if !incomplete { return (input, false) }
    var out = input
    if quote != 0 {
        if esc { out.append(92) }
        out.append(quote)
    }
    for c in stack.reversed() { out.append(c == 40 ? 41 : (c == 91 ? 93 : 125)) }
    return (out, true)
}

/// lang-core statements.ts: split. Statements are `name = expression`, ended by a newline at bracket
/// and ternary depth 0 (a following line starting with `?` continues it). Lines without that shape
/// are skipped.
func split(_ tokens: [Token]) -> [RawStmt] {
    var stmts: [RawStmt] = []
    var pos = 0
    let n = tokens.count
    while pos < n {
        while pos < n && tokens[pos].kind == .newline { pos += 1 }
        if pos >= n || tokens[pos].kind == .eof { break }
        let tok = tokens[pos]
        guard tok.kind == .ident || tok.kind == .type || tok.kind == .stateVar else {
            while pos < n && tokens[pos].kind != .newline && tokens[pos].kind != .eof { pos += 1 }
            continue
        }
        pos += 1
        guard pos < n && tokens[pos].kind == .equals else {
            while pos < n && tokens[pos].kind != .newline && tokens[pos].kind != .eof { pos += 1 }
            continue
        }
        pos += 1
        var expr: [Token] = []
        var depth = 0, ternary = 0
        while pos < n && tokens[pos].kind != .eof {
            let t = tokens[pos].kind
            if t == .newline && depth <= 0 && ternary <= 0 {
                var peek = pos + 1
                while peek < n && tokens[peek].kind == .newline { peek += 1 }
                let next = peek < n ? tokens[peek].kind : .eof
                // (lang-core also tests `:` with ternary > 0 here, which cannot hold at this point.)
                if next == .question { pos = peek; continue }
                break
            }
            if t == .newline { pos += 1; continue }
            switch t {
            case .lParen, .lBrack, .lBrace: depth += 1
            case .rParen, .rBrack, .rBrace: if depth > 0 { depth -= 1 }
            case .question: if depth == 0 { ternary += 1 }
            case .colon: if depth == 0 && ternary > 0 { ternary -= 1 }
            default: break
            }
            expr.append(tokens[pos])
            pos += 1
        }
        if !expr.isEmpty {
            let endTok = pos < n ? tokens[pos] : tokens[n - 1]
            stmts.append(RawStmt(id: tok.name, idTokenKind: tok.kind, tokens: expr[...], start: tok.start,
                                 end: endTok.start, atEnd: endTok.kind == .eof))
        }
    }
    return stmts
}
