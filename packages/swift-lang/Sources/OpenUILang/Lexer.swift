// lang-core parser/lexer.ts: tokenize.

/// lang-core lexer.ts: tokenize. Newlines are tokens; other whitespace and unknown characters are
/// skipped; `#` and `//` start line comments.
func tokenize(_ src: [UInt16]) -> [Token] {
    var tokens: [Token] = []
    tokens.reserveCapacity(src.count / 3 + 2)
    var i = 0
    let n = src.count
    func at(_ k: Int) -> UInt16 { k < n ? src[k] : 0 }
    func push(_ kind: TokenKind, _ width: Int) { tokens.append(Token(kind, start: i)); i += width }
    while i < n {
        while i < n && (src[i] == 32 || src[i] == 9 || src[i] == 13) { i += 1 }
        if i >= n { break }
        let c = src[i]
        switch c {
        case 10: push(.newline, 1); continue
        case 40: push(.lParen, 1); continue
        case 41: push(.rParen, 1); continue
        case 91: push(.lBrack, 1); continue
        case 93: push(.rBrack, 1); continue
        case 123: push(.lBrace, 1); continue
        case 125: push(.rBrace, 1); continue
        case 44: push(.comma, 1); continue
        case 58: push(.colon, 1); continue
        case 61: if at(i + 1) == 61 { push(.eqEq, 2) } else { push(.equals, 1) }; continue
        case 33: if at(i + 1) == 61 { push(.notEq, 2) } else { push(.not, 1) }; continue
        case 62: if at(i + 1) == 61 { push(.greaterEq, 2) } else { push(.greater, 1) }; continue
        case 60: if at(i + 1) == 61 { push(.lessEq, 2) } else { push(.less, 1) }; continue
        case 38: push(.and, at(i + 1) == 38 ? 2 : 1); continue
        case 124: push(.or, at(i + 1) == 124 ? 2 : 1); continue
        case 46: push(.dot, 1); continue
        case 63: push(.question, 1); continue
        case 43: push(.plus, 1); continue
        case 42: push(.star, 1); continue
        default: break
        }
        // Line comment: // or # to the end of the line.
        if c == 35 || (c == 47 && at(i + 1) == 47) {
            while i < n && src[i] != 10 { i += 1 }
            continue
        }
        if c == 47 { push(.slash, 1); continue }
        if c == 37 { push(.percent, 1); continue }
        if c == 34 { lexDoubleQuoted(src, &i, &tokens); continue }
        if c == 39 { lexSingleQuoted(src, &i, &tokens); continue }
        if c == 45 {
            var afterValue = false
            if let prev = tokens.last {
                switch prev.kind {
                case .num, .str, .ident, .type, .rParen, .rBrack, .trueKw, .falseKw, .nullKw, .stateVar, .builtinCall: afterValue = true
                default: break
                }
            }
            if afterValue || !isDigitUnit(at(i + 1)) || i + 1 >= n { push(.minus, 1); continue }
        }
        if isDigitUnit(c) || (c == 45 && i + 1 < n && isDigitUnit(src[i + 1])) {
            let start = i
            if src[i] == 45 { i += 1 }
            while i < n && isDigitUnit(src[i]) { i += 1 }
            if i < n && src[i] == 46 && i + 1 < n && isDigitUnit(src[i + 1]) {
                i += 1
                while i < n && isDigitUnit(src[i]) { i += 1 }
            }
            if i < n && (src[i] == 101 || src[i] == 69) {
                i += 1
                if i < n && (src[i] == 43 || src[i] == 45) { i += 1 }
                while i < n && isDigitUnit(src[i]) { i += 1 }
            }
            var t = Token(.num, start: start)
            t.number = jsStringToNumber(LangText(utf16: Array(src[start..<i])))
            tokens.append(t)
            continue
        }
        if c == 36 && i + 1 < n && isAlphaUnit(src[i + 1]) {
            let start = i
            i += 1
            while i < n && isWordUnit(src[i]) { i += 1 }
            var t = Token(.stateVar, start: start)
            t.name = stringOf(src[start..<i])
            tokens.append(t)
            continue
        }
        if isAlphaUnit(c) {
            let start = i
            while i < n && isWordUnit(src[i]) { i += 1 }
            let word = stringOf(src[start..<i])
            switch word {
            case "true": tokens.append(Token(.trueKw, start: start))
            case "false": tokens.append(Token(.falseKw, start: start))
            case "null": tokens.append(Token(.nullKw, start: start))
            default:
                var t = Token(c >= 65 && c <= 90 ? .type : .ident, start: start)
                t.name = word
                tokens.append(t)
            }
            continue
        }
        if c == 64 && i + 1 < n && isAlphaUnit(src[i + 1]) {
            i += 1
            let start = i
            while i < n && isWordUnit(src[i]) { i += 1 }
            var t = Token(.builtinCall, start: start - 1)
            t.name = stringOf(src[start..<i])
            tokens.append(t)
            continue
        }
        i += 1 // any other character (e.g. emoji)
    }
    tokens.append(Token(.eof, start: n))
    return tokens
}

/// A `"..."` string: JSON-unescaped; if that fails, the raw text between the quotes.
private func lexDoubleQuoted(_ src: [UInt16], _ i: inout Int, _ tokens: inout [Token]) {
    let n = src.count, start = i
    i += 1
    var closed = false, escaped = false
    while i < n {
        let c = src[i]
        if c == 92 { escaped = true; i += 2 }
        else if c == 34 { i += 1; closed = true; break }
        else { i += 1 }
    }
    let end = min(i, n)
    var t = Token(.str, start: start)
    if closed && !escaped {
        // No escapes: JSON.parse would yield the units between the quotes, unless one is a control character.
        let body = src[(start + 1)..<(end - 1)]
        if !body.contains(where: { $0 < 32 }) { t.text = LangText(utf16: Array(body)); tokens.append(t); return }
    }
    var raw = Array(src[start..<end])
    if !closed { raw.append(34) }
    if let value = decodeJSONStringLiteral(raw[...]) {
        t.text = LangText(utf16: value)
    } else {
        // `rawString.replace(/^"|"$/g, "")` on the text as sliced (not the closed copy).
        var s = Array(src[start..<end])[...]
        if s.first == 34 { s = s.dropFirst() }
        if end - start > 1, s.last == 34 { s = s.dropLast() }
        t.text = LangText(utf16: Array(s))
    }
    tokens.append(t)
}

/// A `'...'` string: `\'`, `\\`, `\n`, `\t` unescape, any other escaped unit passes through.
private func lexSingleQuoted(_ src: [UInt16], _ i: inout Int, _ tokens: inout [Token]) {
    let n = src.count, start = i
    i += 1
    var out: [UInt16] = []
    while i < n {
        let c = src[i]
        if c == 92 {
            i += 1
            if i < n {
                let e = src[i]
                out.append(e == 110 ? 10 : (e == 116 ? 9 : e))
                i += 1
            }
        } else if c == 39 {
            i += 1
            break
        } else {
            out.append(c)
            i += 1
        }
    }
    var t = Token(.str, start: start)
    t.text = LangText(utf16: out)
    tokens.append(t)
}
