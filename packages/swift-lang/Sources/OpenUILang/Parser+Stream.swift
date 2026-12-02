// lang-core parser/parser.ts: createStreamParser (push, set, getResult; addStmt, scanNewCompleted,
// currentResult).

/// lang-core `StreamParser`: one streaming session. A value type: it holds the text received so far,
/// scan state, and immutable parsed statements; it shares no mutable state.
///
/// Semantics (lang-core's, with the spec answer where lang-core's own statement scan diverges): a
/// finished stream equals the batch parse of the same text, except that a trailing redefinition whose
/// own text still needs closing keeps the earlier definition; while streaming, a trailing `$name`
/// that may still be growing is not auto-declared. `finish()` is per call, like lang-core's
/// `getResult(true)`: it does not seal the session, and truncated text stays `incomplete`.
///
/// One parse path: completed statements are parsed once, by the batch statement parser,
/// when a newline ends them at bracket depth 0. The incremental bookkeeping leaves itself for good
/// (every later result is a batch parse of the whole buffer) on anything it does not model exactly:
/// a fence or comment character, a quote before a statement's `=`, a depth-0 `?` or `:`, a `?` line
/// continuation, or a closer that does not match its opener.
public struct StreamParser: Sendable {
    let library: Library
    private var buffer: [UInt16] = []
    private var completed = StatementTable()
    /// How often each name is referenced by the completed statements (refs and `$state` reads).
    private var completedRefs: [String: Int] = [:]
    private var refsByStatement: [String: Set<String>] = [:]
    private var start = 0
    private var scan = 0
    private var quote: UInt16 = 0
    private var escape = false
    /// Open brackets of the pending text (both the statement splitter's depth and autoClose's stack).
    private var stack: [UInt16] = []
    /// Open `?` at bracket depth 0 in the pending statement.
    private var ternary = 0
    private var pendingNewline = false
    private var pendingOperators = 0
    private var pendingState = false
    private var incremental = true
    private var latest: ParseResult?
    private enum Mode { case leading, plain, fenced, closed }
    private enum FirstLine { case pending, program, other }
    private var mode = Mode.leading
    private var atLineStart = true
    private var lineStartAt = 0
    private var codeLineStart = 0
    private var firstCodeLine = FirstLine.pending
    /// Where the closing fence starts (closed mode).
    private var programEnd = 0
    /// Code (not whitespace or comments) was seen in the program text.
    private var sawCode = false
    /// The end of a run of blank lines already checked for a `?` continuation.
    private var blankRunEnd = 0
    private var inComment = false
    /// The last scanned unit that is not a word character (for the trailing `$name` check).
    private var lastNonWord = -1
    /// The open string literal (where it starts) and its value so far, decoded as the lexer decodes it.
    private var quoteStart = 0
    private var decoded: [UInt16] = []
    private var decodeValid = true
    private var hexLeft = 0
    private var hexValue: UInt16 = 0
    /// The scan stopped after a newline because the next line has not arrived.
    private var waitingForNextLine = false

    init(library: Library) { self.library = library }

    /// lang-core `push(chunk)`: appends and returns the current result.
    public mutating func push(_ chunk: LangText) -> ParseResult {
        buffer.append(contentsOf: chunk.utf16)
        return refresh()
    }

    /// lang-core `set(fullText)`: pushes only the new part, or starts over when the text was replaced.
    public mutating func set(_ fullText: LangText) -> ParseResult {
        if fullText.utf16.count < buffer.count || !fullText.utf16.starts(with: buffer) {
            self = StreamParser(library: library)
        }
        buffer.append(contentsOf: fullText.utf16[buffer.count...])
        return refresh()
    }

    /// lang-core `getResult(true)`: the result with the stream treated as ended.
    public func finish() -> ParseResult { snapshot(complete: true) }

    /// lang-core `getResult()`: the latest result.
    public var result: ParseResult { latest ?? snapshot(complete: false) }

    private mutating func refresh() -> ParseResult {
        scanAppended()
        let r = snapshot(complete: false)
        latest = r
        return r
    }

    /// lang-core parser.ts: scanNewCompleted (over the preprocessed view, as lang-core scans `cleaned`).
    /// Comments are skipped as `stripComments` removes them; a program inside one leading fence is
    /// scanned from its first line to the closing fence. Anything else that preprocessing could
    /// revise ends the incremental path.
    private mutating func scanAppended() {
        waitingForNextLine = false
        while scan < buffer.count && incremental {
            if mode == .leading { if !scanLeading() { return }; continue }
            if mode == .closed {
                if !isJSWhitespace(buffer[scan]) { incremental = false; return }
                scan += 1; continue
            }
            let c = buffer[scan]
            if !isWordUnit(c) { lastNonWord = scan }
            if inComment {
                if c == 10 { inComment = false } else { scan += 1; continue }
            }
            if atLineStart && mode == .fenced && c != 10 {
                if let end = fenceAt(scan) {
                    if end < 0 { return } // the line is not complete yet
                    if quote == 39 { incremental = false; return }
                    if quote == 0 { programEnd = lineStartAt; mode = .closed; scan = end; continue }
                }
            }
            if atLineStart && c != 32 && c != 9 {
                // lang-core's fence scan protects only "..." strings: a fence line inside '...' is a fence.
                if quote == 39 && c == 96 && mode == .plain { incremental = false; return }
                atLineStart = false
            }
            if quote != 0 {
                decodeStringUnit(c)
                if c == 10 { atLineStart = true; lineStartAt = scan + 1 }
                scan += 1
                continue
            }
            if c == 96 && mode == .plain { incremental = false; return } // a fence may revise earlier text
            if c == 35 || c == 47 {
                if c == 47 {
                    guard scan + 1 < buffer.count else { return } // `/` or `//`: wait for the next unit
                    if buffer[scan + 1] != 47 { noteCode(); pendingOperators += 1; scan += 1; continue }
                }
                inComment = true
                continue
            }
            if c == 34 || c == 39 {
                if stack.isEmpty && !buffer[start..<scan].contains(61) { incremental = false; return }
                noteCode(); quote = c; quoteStart = scan; decoded = []; decodeValid = true; hexLeft = 0; scan += 1
                continue
            }
            // Ternary depth at bracket depth 0, as lang-core's statement scan and `split` track it. A `?` or
            // `:` on a line that does not start a statement (which `split` skips whole) leaves the path.
            if (c == 63 || c == 58) && stack.isEmpty {
                if !startsStatement(buffer[start..<scan]) { incremental = false; return }
                if c == 63 { ternary += 1 } else if ternary > 0 { ternary -= 1 }
            }
            if !isJSWhitespace(c) { noteCode() }
            switch c {
            case 36: pendingState = true
            case 33, 37, 38, 42, 43, 45, 46, 60, 61, 62, 63, 124: pendingOperators += 1
            case 40, 91, 123: pendingOperators += 1; stack.append(c)
            case 41, 93, 125:
                guard (c == 41 && stack.last == 40) || (c == 93 && stack.last == 91) || (c == 125 && stack.last == 123) else {
                    incremental = false
                    return
                }
                stack.removeLast()
            case 10:
                if mode == .fenced && sawCode && firstCodeLine == .pending {
                    firstCodeLine = startsProgramLine(buffer[codeLineStart..<scan]) ? .program : .other
                    if firstCodeLine == .other { incremental = false; return }
                }
                atLineStart = true; lineStartAt = scan + 1
                if stack.isEmpty && ternary == 0 {
                    if scan < blankRunEnd { commit(scan); scan += 1; continue }
                    var peek = scan + 1
                    while peek < buffer.count && (buffer[peek] == 9 || buffer[peek] == 10 || buffer[peek] == 13 || buffer[peek] == 32) { peek += 1 }
                    if peek >= buffer.count { waitingForNextLine = true; return } // the next line may continue with `?`
                    if buffer[peek] == 63 { pendingNewline = true; scan += 1; continue } // a ternary continues on the next line
                    blankRunEnd = peek
                    commit(scan)
                } else { pendingNewline = true }
            default: break
            }
            scan += 1
        }
    }

    /// One unit inside a string: tracks the closing quote and decodes the value (JSON escapes for
    /// `"..."`, where anything JSON rejects makes the lexer fall back to the raw text; the simple
    /// escapes of `'...'`).
    private mutating func decodeStringUnit(_ c: UInt16) {
        if escape {
            escape = false
            if quote == 39 { decoded.append(c == 110 ? 10 : (c == 116 ? 9 : c)); return }
            switch c {
            case 34, 47, 92: decoded.append(c)
            case 98: decoded.append(8)
            case 102: decoded.append(12)
            case 110: decoded.append(10)
            case 114: decoded.append(13)
            case 116: decoded.append(9)
            case 117: hexLeft = 4; hexValue = 0
            default: decodeValid = false
            }
            return
        }
        if hexLeft > 0 {
            let d: UInt16? = isDigitUnit(c) ? c - 48 : (c >= 97 && c <= 102 ? c - 87 : (c >= 65 && c <= 70 ? c - 55 : nil))
            if let d {
                hexValue = hexValue * 16 + d; hexLeft -= 1
                if hexLeft == 0 { decoded.append(hexValue) }
                return
            }
            decodeValid = false; hexLeft = 0
        }
        if c == 92 { escape = true; return }
        if c == quote { quote = 0; return }
        if quote == 34 && c < 32 { decodeValid = false }
        decoded.append(c)
    }

    /// The leading text: whitespace, then either a fence opener (the program is its body) or code.
    private mutating func scanLeading() -> Bool {
        while scan < buffer.count && isJSWhitespace(buffer[scan]) { scan += 1 }
        guard scan < buffer.count else { return false }
        guard buffer[scan] == 96, let end = fenceAt(scan) else { mode = .plain; start = scan; lineStartAt = scan; return true }
        if end < 0 { return false }
        guard openerLine(scan, end) else { incremental = false; return false }
        mode = .fenced; scan = end; start = end; lineStartAt = end; atLineStart = true
        return true
    }

    /// If a fence line (`[ \t]*```...`) starts at `k`: the offset after its newline, -1 when the line
    /// is not complete yet, nil when it is not a fence line.
    private func fenceAt(_ k: Int) -> Int? {
        var i = k
        while i < buffer.count && (buffer[i] == 32 || buffer[i] == 9) { i += 1 }
        if i + 3 > buffer.count { return buffer[i...].allSatisfy({ $0 == 96 }) ? -1 : nil }
        guard buffer[i] == 96, buffer[i + 1] == 96, buffer[i + 2] == 96 else { return nil }
        guard let nl = buffer[i...].firstIndex(of: 10) else { return -1 }
        return nl + 1
    }

    /// A supported opener: an empty rest, and a tag other than openui-js.
    private func openerLine(_ k: Int, _ end: Int) -> Bool {
        var i = k
        while buffer[i] == 32 || buffer[i] == 9 { i += 1 }
        i += 3
        while i < end - 1 && (buffer[i] == 32 || buffer[i] == 9) { i += 1 }
        let tagStart = i
        while i < end - 1 && (isWordUnit(buffer[i]) || buffer[i] == 46 || buffer[i] == 43 || buffer[i] == 45) { i += 1 }
        let tag = stringOf(buffer[tagStart..<i]).lowercased()
        let rest = buffer[i..<(end - 1)]
        return tag != "openui-js" && rest.allSatisfy({ $0 == 32 || $0 == 9 || $0 == 13 })
    }

    /// Whether the first code line of a fenced block starts a statement (lang-core startsProgram).
    private func startsProgramLine(_ line: ArraySlice<UInt16>) -> Bool { startsStatement(stripComments(Array(line))[...]) }

    private mutating func noteCode() {
        if !sawCode { sawCode = true; codeLineStart = lineStartAt }
    }

    /// lang-core parser.ts: addStmt (completed statements, parsed once; a redefinition replaces).
    private mutating func commit(_ end: Int) {
        let text = stripComments(Array(buffer[start..<end]))
        for raw in split(tokenize(text)) {
            let parsed = parseStatement(raw, source: text)
            let s = Statement(id: parsed.id, kind: parsed.kind, expr: parsed.expr, exceeded: parsed.exceeded,
                              pending: false, needsClosing: false, raw: parsed.raw, stateReads: parsed.stateReads)
            for r in refsByStatement[s.id] ?? [] { completedRefs[r, default: 1] -= 1 }
            var refs = Set<String>()
            s.expr.walk { n in
                switch n.kind { case .ref(let x), .stateRef(let x): refs.insert(x); default: break }
            }
            for r in refs { completedRefs[r, default: 0] += 1 }
            refsByStatement[s.id] = refs
            completed.set(s)
        }
        start = end + 1
        pendingState = false; pendingNewline = false; pendingOperators = 0
    }

    /// lang-core parser.ts: currentResult.
    private func snapshot(complete: Bool) -> ParseResult {
        // Undecided leading text (a possible fence opener) is short: parse it as a batch.
        guard incremental && mode != .leading else { return parseProgram(buffer, library: library, streaming: true, complete: complete) }
        var incomplete = quote != 0 || !stack.isEmpty
        var codeSeen = sawCode
        var table = StatementView(completed)
        var partialRef: PartialRef? = nil
        let fullyScanned = scan >= buffer.count || waitingForNextLine
        let tail = fullyScanned && (unreadHead(complete: complete) != nil || canUseOpenString)
            ? buffer[start..<buffer.count] : trimJS(stripComments(Array(buffer[start..<(mode == .closed ? programEnd : buffer.count)]))[...])
        if !fullyScanned {
            // The scan waits on a unit it cannot classify yet (`/`, a fence line): read the tail as written.
            incomplete = autoClose(Array(tail)).wasIncomplete
            codeSeen = codeSeen || !tail.isEmpty
        }
        if let name = unreadPending(tail, complete: complete) {
            // Nothing reads it yet: the batch parse would only list it as an orphan.
            table.set(Statement(id: name, kind: .value, expr: .null, exceeded: false, pending: true, needsClosing: false, raw: Array(tail), deferred: true))
        } else if let pending = openStringTail() {
            for s in pending where !(table.has(s.id) && s.needsClosing) { table.set(s) }
        } else if !tail.isEmpty {
            var pending: [Statement] = []
            let text = Array(tail)
            for raw in split(tokenize(autoClose(text).text)) {
                let s = parseStatement(raw, source: text)
                if table.has(s.id) && s.needsClosing { continue }
                table.set(s)
                pending.append(s)
            }
            if !complete { partialRef = trailingStateName(buffer, pending) }
        }
        if table.isEmpty { return emptyResult(library, incomplete: incomplete || !codeSeen) }
        return buildResult(table, incomplete: incomplete, statementCount: table.count, library: library, partialRef: partialRef)
    }

    /// Whether the pending text is a statement cut inside a string literal that the scan decoded
    /// (the long-string case): its tokens are the short prefix plus the decoded string.
    private var canUseOpenString: Bool {
        guard quote != 0, scan >= buffer.count, !escape, hexLeft == 0, decodeValid, mode != .closed,
              quoteStart >= start, let last = buffer.last, !isJSWhitespace(last), !endsWithStateName else { return false }
        return true
    }

    /// The buffer ends with `$name` (lang-core's `/\$\w+$/`).
    private var endsWithStateName: Bool {
        lastNonWord >= 0 && lastNonWord < buffer.count - 1 && buffer[lastNonWord] == 36
    }

    private func openStringTail() -> [Statement]? {
        guard canUseOpenString else { return nil }
        let prefix = Array(trimJS(stripComments(Array(buffer[start..<quoteStart]))[...]))
        var tokens = tokenize(prefix)
        tokens.removeLast()
        var str = Token(.str, start: prefix.count)
        str.text = LangText(utf16: decoded)
        tokens.append(str)
        let end = prefix.count + buffer.count - quoteStart
        for c in stack.reversed() { tokens.append(Token(c == 40 ? .rParen : (c == 91 ? .rBrack : .rBrace), start: end)) }
        tokens.append(Token(.eof, start: end))
        return split(tokens).map { raw in
            let parsed = parseExpression(raw.tokens, statementId: raw.id)
            return Statement(id: raw.id, kind: classifyStatement(raw, parsed.node), expr: parsed.node, exceeded: parsed.exceeded,
                             pending: raw.atEnd, needsClosing: raw.atEnd, raw: [], stateReads: parsed.stateReads)
        }
    }

    private func unreadHead(complete: Bool) -> String? { unreadPending(buffer[start...], complete: complete) }

    /// The name of a one-line pending value statement nothing reads yet, whose text need not be parsed
    /// on every push. Anything else is parsed: the final result, a redefinition, state reads, a query
    /// or mutation, more than one line, or text that could reach the depth limit.
    private func unreadPending(_ text: ArraySlice<UInt16>, complete: Bool) -> String? {
        guard !complete, completed.has("root"), !pendingState, !pendingNewline, pendingOperators + 2 < nestingLimit else { return nil }
        let u = text
        var p = u.startIndex
        while p < u.endIndex && isJSWhitespace(u[p]) { p += 1 }
        let nameStart = p
        guard p < u.endIndex, isAlphaUnit(u[p]) else { return nil }
        while p < u.endIndex && isWordUnit(u[p]) { p += 1 }
        let name = stringOf(u[nameStart..<p])
        guard !["root", "true", "false", "null"].contains(name), !completed.has(name), (completedRefs[name] ?? 0) == 0 else { return nil }
        while p < u.endIndex && (u[p] == 9 || u[p] == 13 || u[p] == 32) { p += 1 }
        guard p < u.endIndex, u[p] == 61, p + 1 < u.endIndex, u[p + 1] != 61 else { return nil }
        p += 1
        while p < u.endIndex && (u[p] == 9 || u[p] == 13 || u[p] == 32) { p += 1 }
        guard p < u.endIndex else { return nil }
        let headStart = p
        while p < u.endIndex && isWordUnit(u[p]) { p += 1 }
        let head = stringOf(u[headStart..<p])
        if head == "Query" || head == "Mutation" || u[headStart] == 40 || u[headStart] == 64 { return nil }
        if head.isEmpty && ![34, 39, 91, 123, 45].contains(u[headStart]) { return nil }
        return name
    }
}
