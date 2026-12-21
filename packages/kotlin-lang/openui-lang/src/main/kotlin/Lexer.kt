package com.openui.lang

/** lang-core parser/lexer.ts. */
internal object Lexer {
    private fun isAlpha(c: Char): Boolean = (c in 'a'..'z') || (c in 'A'..'Z') || c == '_'
    private fun isDigit(c: Char): Boolean = c in '0'..'9'

    /** lang-core lexer.ts: tokenize. Ends with an EOF token at `src.length`. */
    fun tokenize(src: CharSequence): TokenList {
        val tokens = TokenList(src.length / 3 + 8)
        var i = 0
        val n = src.length
        while (i < n) {
            while (i < n && (src[i] == ' ' || src[i] == '\t' || src[i] == '\r')) i++
            if (i >= n) break
            val c = src[i]
            when (c) {
                '\n' -> { tokens.add(TokenKind.Newline, null, i); i++; continue }
                '(' -> { tokens.add(TokenKind.LParen, null, -1); i++; continue }
                ')' -> { tokens.add(TokenKind.RParen, null, -1); i++; continue }
                '[' -> { tokens.add(TokenKind.LBrack, null, -1); i++; continue }
                ']' -> { tokens.add(TokenKind.RBrack, null, -1); i++; continue }
                '{' -> { tokens.add(TokenKind.LBrace, null, -1); i++; continue }
                '}' -> { tokens.add(TokenKind.RBrace, null, -1); i++; continue }
                ',' -> { tokens.add(TokenKind.Comma, null, -1); i++; continue }
                ':' -> { tokens.add(TokenKind.Colon, null, -1); i++; continue }
                '=' -> {
                    if (i + 1 < n && src[i + 1] == '=') { tokens.add(TokenKind.EqEq, null, -1); i += 2 } else { tokens.add(TokenKind.Equals, null, -1); i++ }
                    continue
                }
                '!' -> {
                    if (i + 1 < n && src[i + 1] == '=') { tokens.add(TokenKind.NotEq, null, -1); i += 2 } else { tokens.add(TokenKind.Not, null, -1); i++ }
                    continue
                }
                '>' -> {
                    if (i + 1 < n && src[i + 1] == '=') { tokens.add(TokenKind.GreaterEq, null, -1); i += 2 } else { tokens.add(TokenKind.Greater, null, -1); i++ }
                    continue
                }
                '<' -> {
                    if (i + 1 < n && src[i + 1] == '=') { tokens.add(TokenKind.LessEq, null, -1); i += 2 } else { tokens.add(TokenKind.Less, null, -1); i++ }
                    continue
                }
                '&' -> {
                    tokens.add(TokenKind.And, null, -1)
                    i += if (i + 1 < n && src[i + 1] == '&') 2 else 1
                    continue
                }
                '|' -> {
                    tokens.add(TokenKind.Or, null, -1)
                    i += if (i + 1 < n && src[i + 1] == '|') 2 else 1
                    continue
                }
                '.' -> { tokens.add(TokenKind.Dot, null, -1); i++; continue }
                '?' -> { tokens.add(TokenKind.Question, null, -1); i++; continue }
                '+' -> { tokens.add(TokenKind.Plus, null, -1); i++; continue }
                '*' -> { tokens.add(TokenKind.Star, null, -1); i++; continue }
            }
            // Line comment: // or # to the end of the line.
            if (c == '#' || (c == '/' && i + 1 < n && src[i + 1] == '/')) {
                while (i < n && src[i] != '\n') i++
                continue
            }
            if (c == '/') { tokens.add(TokenKind.Slash, null, -1); i++; continue }
            if (c == '%') { tokens.add(TokenKind.Percent, null, -1); i++; continue }
            if (c == '"') {
                i = doubleQuoted(src, i, tokens)
                continue
            }
            if (c == '\'') {
                i = singleQuoted(src, i, tokens)
                continue
            }
            if (c == '-') {
                val afterValue = tokens.size > 0 && when (tokens.kind(tokens.size - 1)) {
                    TokenKind.Num, TokenKind.Str, TokenKind.Ident, TokenKind.Type, TokenKind.RParen, TokenKind.RBrack,
                    TokenKind.True, TokenKind.False, TokenKind.Null, TokenKind.StateVar, TokenKind.BuiltinCall -> true
                    else -> false
                }
                if (afterValue || !(i + 1 < n && isDigit(src[i + 1]))) {
                    tokens.add(TokenKind.Minus, null, -1)
                    i++
                    continue
                }
            }
            if (isDigit(c) || (c == '-' && i + 1 < n && isDigit(src[i + 1]))) {
                val start = i
                i = scanNumber(src, i)
                tokens.add(TokenKind.Num, JsCoercion.stringToNumber(src.subSequence(start, i).toString()), -1)
                continue
            }
            if (c == '$' && i + 1 < n && isAlpha(src[i + 1])) {
                val start = i
                i++
                while (i < n && JsCoercion.isAsciiWord(src[i])) i++
                tokens.add(TokenKind.StateVar, src.subSequence(start, i).toString(), start)
                continue
            }
            if (isAlpha(c)) {
                val start = i
                while (i < n && JsCoercion.isAsciiWord(src[i])) i++
                val word = src.subSequence(start, i).toString()
                when (word) {
                    "true" -> tokens.add(TokenKind.True, null, -1)
                    "false" -> tokens.add(TokenKind.False, null, -1)
                    "null" -> tokens.add(TokenKind.Null, null, -1)
                    else -> tokens.add(if (c in 'A'..'Z') TokenKind.Type else TokenKind.Ident, word, start)
                }
                continue
            }
            if (c == '@' && i + 1 < n && isAlpha(src[i + 1])) {
                i++
                val start = i
                while (i < n && JsCoercion.isAsciiWord(src[i])) i++
                tokens.add(TokenKind.BuiltinCall, src.subSequence(start, i).toString(), -1)
                continue
            }
            i++ // any other character (e.g. emoji)
        }
        tokens.add(TokenKind.EOF, null, n)
        return tokens
    }

    /** The end of the number literal at [from] (a leading `-`, digits, an optional fraction and exponent). */
    private fun scanNumber(src: CharSequence, from: Int): Int {
        val n = src.length
        var i = from
        if (src[i] == '-') i++
        while (i < n && isDigit(src[i])) i++
        if (i < n && src[i] == '.' && i + 1 < n && isDigit(src[i + 1])) {
            i++
            while (i < n && isDigit(src[i])) i++
        }
        if (i < n && (src[i] == 'e' || src[i] == 'E')) {
            i++
            if (i < n && (src[i] == '+' || src[i] == '-')) i++
            while (i < n && isDigit(src[i])) i++
        }
        return i
    }

    /** A double-quoted string: `JSON.parse` of the raw text (closed if needed), else the text without its quotes. */
    private fun doubleQuoted(src: CharSequence, from: Int, tokens: TokenList): Int {
        var i = from + 1
        val n = src.length
        var closed = false
        while (i < n) {
            val ch = src[i]
            if (ch == '\\') i += 2
            else if (ch == '"') { i++; closed = true; break }
            else i++
        }
        if (i > n) i = n
        val raw = src.subSequence(from, i).toString()
        val parsed = jsonString(if (closed) raw else "$raw\"")
        if (parsed != null) tokens.add(TokenKind.Str, parsed, -1)
        else {
            // rawString.replace(/^"|"$/g, "")
            var a = 0
            var b = raw.length
            if (b > 0 && raw[0] == '"') a = 1
            if (b > a && raw[b - 1] == '"') b--
            tokens.add(TokenKind.Str, raw.substring(a, b), -1)
        }
        return i
    }

    /** `JSON.parse` of a complete JSON string literal, or null when it is not one. */
    fun jsonString(lit: String): String? {
        val n = lit.length
        if (n < 2 || lit[0] != '"' || lit[n - 1] != '"') return null
        val sb = StringBuilder(n)
        var i = 1
        while (i < n - 1) {
            val c = lit[i]
            if (c == '"') return null
            if (c < ' ') return null
            if (c == '\\') {
                i = JsCoercion.jsonEscape(lit, i + 1, n - 1, sb)
                if (i < 0) return null
                continue
            }
            sb.append(c)
            i++
        }
        return sb.toString()
    }

    private fun singleQuoted(src: CharSequence, from: Int, tokens: TokenList): Int {
        var i = from + 1
        val n = src.length
        val sb = StringBuilder()
        while (i < n) {
            val ch = src[i]
            if (ch == '\\') {
                i++
                if (i < n) {
                    when (val esc = src[i]) {
                        '\'' -> sb.append('\'')
                        '\\' -> sb.append('\\')
                        'n' -> sb.append('\n')
                        't' -> sb.append('\t')
                        else -> sb.append(esc)
                    }
                    i++
                }
            } else if (ch == '\'') {
                i++
                break
            } else {
                sb.append(ch)
                i++
            }
        }
        tokens.add(TokenKind.Str, sb.toString(), -1)
        return i
    }
}
