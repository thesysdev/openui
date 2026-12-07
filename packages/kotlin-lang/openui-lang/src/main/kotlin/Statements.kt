package com.openui.lang

/** lang-core parser/statements.ts: RawStmt. `tokens` are the expression's tokens (depth-0 newlines dropped). */
internal class RawStmt(
    @JvmField val id: String,
    @JvmField val idKind: TokenKind,
    @JvmField val tokens: TokenList,
    /** Source offsets: `start` at the identifier, `end` at the newline (or end of input) closing the statement. */
    @JvmField val start: Int,
    @JvmField val end: Int,
)

/** lang-core parser/statements.ts. */
internal object Statements {
    class Closed(@JvmField val text: String, @JvmField val wasIncomplete: Boolean)

    /** lang-core statements.ts: autoClose. Closes an open string and open brackets (typed matching). */
    fun autoClose(input: String): Closed {
        val stack = StringBuilder()
        var inStr = 0.toChar()
        var esc = false
        for (c in input) {
            if (esc) { esc = false; continue }
            if (c == '\\' && inStr != 0.toChar()) { esc = true; continue }
            if (inStr != 0.toChar()) { if (c == inStr) inStr = 0.toChar(); continue }
            if (c == '"' || c == '\'') { inStr = c; continue }
            if (c == '(' || c == '[' || c == '{') stack.append(c)
            else if (stack.isNotEmpty() && ((c == ')' && stack[stack.length - 1] == '(') ||
                    (c == ']' && stack[stack.length - 1] == '[') || (c == '}' && stack[stack.length - 1] == '{'))) {
                stack.setLength(stack.length - 1)
            }
        }
        val incomplete = inStr != 0.toChar() || stack.isNotEmpty()
        if (!incomplete) return Closed(input, false)
        val out = StringBuilder(input.length + stack.length + 2).append(input)
        if (inStr != 0.toChar()) {
            if (esc) out.append('\\')
            out.append(inStr)
        }
        for (j in stack.length - 1 downTo 0) {
            out.append(when (stack[j]) { '(' -> ')'; '[' -> ']'; else -> '}' })
        }
        return Closed(out.toString(), true)
    }

    /** lang-core statements.ts: split. Lines without `name =` shape are skipped whole. */
    fun split(tokens: TokenList): ArrayList<RawStmt> {
        val stmts = ArrayList<RawStmt>()
        var pos = 0
        val n = tokens.size
        // The first `?`/`:` after a run of newlines, hoisted so a run is scanned once (lang-core peeks per newline).
        var peekFrom = -1
        var peekKind = TokenKind.EOF
        while (pos < n) {
            while (pos < n && tokens.kind(pos) == TokenKind.Newline) pos++
            if (pos >= n || tokens.kind(pos) == TokenKind.EOF) break
            val idKind = tokens.kind(pos)
            if (idKind != TokenKind.Ident && idKind != TokenKind.Type && idKind != TokenKind.StateVar) {
                while (pos < n && tokens.kind(pos) != TokenKind.Newline && tokens.kind(pos) != TokenKind.EOF) pos++
                continue
            }
            val idPos = pos
            val id = tokens.text(pos)
            pos++
            if (pos >= n || tokens.kind(pos) != TokenKind.Equals) {
                while (pos < n && tokens.kind(pos) != TokenKind.Newline && tokens.kind(pos) != TokenKind.EOF) pos++
                continue
            }
            pos++
            val expr = TokenList(16)
            var depth = 0
            var ternary = 0
            while (pos < n && tokens.kind(pos) != TokenKind.EOF) {
                val tt = tokens.kind(pos)
                if (tt == TokenKind.Newline && depth <= 0 && ternary <= 0) {
                    if (peekFrom <= pos) {
                        var peek = pos + 1
                        while (peek < n && tokens.kind(peek) == TokenKind.Newline) peek++
                        peekFrom = peek
                        peekKind = if (peek < n) tokens.kind(peek) else TokenKind.EOF
                    }
                    if (peekKind == TokenKind.Question || (peekKind == TokenKind.Colon && ternary > 0)) { pos++; continue }
                    break
                }
                if (tt == TokenKind.Newline) { pos++; continue }
                if (tt == TokenKind.LParen || tt == TokenKind.LBrack || tt == TokenKind.LBrace) depth++
                else if ((tt == TokenKind.RParen || tt == TokenKind.RBrack || tt == TokenKind.RBrace) && depth > 0) depth--
                else if (tt == TokenKind.Question && depth == 0) ternary++
                else if (tt == TokenKind.Colon && depth == 0 && ternary > 0) ternary--
                expr.add(tt, tokens.value(pos), tokens.start(pos))
                pos++
            }
            if (expr.size > 0) {
                val end = if (pos < n) tokens.start(pos) else -1
                stmts.add(RawStmt(id, idKind, expr, tokens.start(idPos), end))
            }
        }
        return stmts
    }
}
