package com.openui.ksp

import org.jetbrains.kotlin.com.intellij.psi.tree.IElementType
import org.jetbrains.kotlin.lexer.KotlinLexer
import org.jetbrains.kotlin.lexer.KtTokens

/**
 * Default values read from source. KSP exposes only `hasDefault`, not the expression, so the
 * processor tokenizes the declaring file with Kotlin's own lexer (kotlin-compiler-embeddable, a
 * build-time dependency of this processor only), finds the parameter at the line KSP reports, and
 * classifies exactly its default expression. Only constants are accepted.
 */
public object SourceDefaults {
    /** One token of the default expression (whitespace and comments dropped). */
    public class Token(public val type: IElementType, public val text: String) {
        override fun toString(): String = "$type($text)"
    }

    /** A constant default. */
    public sealed class Constant {
        /** A number literal; [kotlin] as written, [json] its value as a JSON number. */
        public class Number(public val kotlin: String, public val json: String) : Constant()
        /** A string literal without templates; [value] is the decoded text. */
        public class Text(public val value: String) : Constant()
        public class Bool(public val value: Boolean) : Constant()
        public data object Null : Constant()
        /** A name, possibly qualified (`Tone.Neutral`, `Neutral`, `a.b.Tone.Neutral`): an enum entry candidate. */
        public class Name(public val segments: List<String>) : Constant()
        /** `emptyList()` or `listOf(<constants>)` (no nested lists): Swift's `[]` / an array literal. */
        internal class Items(val values: List<Constant>) : Constant()
        /** `emptyMap()` or `mapOf()`: Swift's `[:]`. */
        public data object EmptyMap : Constant()
    }

    private val skipped = setOf(KtTokens.WHITE_SPACE, KtTokens.EOL_COMMENT, KtTokens.BLOCK_COMMENT, KtTokens.DOC_COMMENT, KtTokens.SHEBANG_COMMENT)

    private fun tokens(src: String, from: Int): List<Pair<Token, Int>> {
        val lexer = KotlinLexer()
        lexer.start(src, from, src.length)
        val out = ArrayList<Pair<Token, Int>>()
        while (true) {
            val t = lexer.tokenType ?: break
            if (t !in skipped) out.add(Token(t, lexer.tokenText) to lexer.tokenStart)
            lexer.advance()
        }
        return out
    }

    /**
     * The tokens of the default expression of parameter [name] declared at or after [line]
     * (1-based) of [src]; an empty list when the parameter has no default, null when the parameter
     * is not found.
     */
    public fun defaultTokens(src: String, line: Int, name: String): List<Token>? = param(src, line, name)?.default

    /** One parameter as written: its type ([type], source text) and its default expression's tokens ([default], empty for none). */
    public class Param(public val type: String, public val default: List<Token>)

    /**
     * The `import` lines of [src] as written (`import a.b.C`, `import a.b.C as D`, `import a.b.*`), in
     * order: generated code next to a declaration copies them, so the types it repeats from the source
     * mean what they mean there.
     */
    private val DECLARATION_KEYWORDS = setOf(KtTokens.FUN_KEYWORD, KtTokens.CLASS_KEYWORD, KtTokens.INTERFACE_KEYWORD, KtTokens.OBJECT_KEYWORD,
        KtTokens.VAL_KEYWORD, KtTokens.VAR_KEYWORD, KtTokens.TYPE_ALIAS_KEYWORD)

    public fun imports(src: String): List<String> {
        val out = ArrayList<String>()
        val toks = tokens(src, 0)
        var i = 0
        // File annotations come first (`@file:OptIn(ExperimentalFoundationApi::class)`, `@file:[A B("x")]`):
        // what is inside their brackets, over any number of lines, is skipped, as is a keyword after `::`.
        var depth = 0
        while (i < toks.size) {
            val type = toks[i].first.type
            when (type) {
                KtTokens.LPAR, KtTokens.LBRACKET, KtTokens.LBRACE -> { depth++; i++; continue }
                KtTokens.RPAR, KtTokens.RBRACKET, KtTokens.RBRACE -> { if (depth > 0) depth--; i++; continue }
            }
            if (depth > 0 || (i > 0 && toks[i - 1].first.type == KtTokens.COLONCOLON)) { i++; continue }
            // Imports precede the declarations: past the first one, `import` is a name (`val import = 1`).
            if (type in DECLARATION_KEYWORDS) break
            if (type == KtTokens.IMPORT_KEYWORD || (type == KtTokens.IDENTIFIER && toks[i].first.text == "import")) {
                val start = toks[i].second
                var j = i + 1
                // The path, `.*` and an alias: identifiers, dots, `*` and `as` on the import's line.
                val lineEnd = src.indexOf('\n', start).let { if (it < 0) src.length else it }
                var end = start
                while (j < toks.size && toks[j].second < lineEnd && toks[j].first.type != KtTokens.SEMICOLON) {
                    end = toks[j].second + toks[j].first.text.length
                    j++
                }
                out.add(src.substring(start, end))
                i = j
                continue
            }
            i++
        }
        return out
    }

    /** Parameter [name] declared at or after [line] (1-based) of [src] as written ([Param]); null when it is not found. */
    public fun param(src: String, line: Int, name: String): Param? {
        var off = 0
        repeat(line - 1) { off = src.indexOf('\n', off) + 1 }
        val toks = tokens(src, off)
        var i = 0
        // The parameter: its name followed by `:` (annotations before it are skipped over), at the
        // parameter list's depth, so a name inside a function type (`((label: String) -> Unit)?`) or an
        // earlier default is not taken. When the line opens the declaration (`fun X(` / `class X(` /
        // `constructor(`), that depth is 1; otherwise the line starts inside the list (depth 0, or
        // the lowest depth reached when the line starts inside an earlier parameter's parentheses).
        var depth = 0
        var lowest = 0
        var declaration = false
        var listDepth = -1
        while (i + 1 < toks.size) {
            val (t, _) = toks[i]
            when (t.type) {
                KtTokens.FUN_KEYWORD, KtTokens.CLASS_KEYWORD, KtTokens.CONSTRUCTOR_KEYWORD -> if (depth == 0 && listDepth < 0) declaration = true
                KtTokens.LPAR, KtTokens.LBRACKET, KtTokens.LBRACE -> { if (declaration && depth == 0 && listDepth < 0 && t.type == KtTokens.LPAR) listDepth = 1; depth++ }
                KtTokens.RPAR, KtTokens.RBRACKET, KtTokens.RBRACE -> { depth--; if (depth < lowest) lowest = depth }
            }
            val level = if (listDepth > 0) listDepth else lowest
            if (depth == level && t.type == KtTokens.IDENTIFIER && t.text.removeSurrounding("`") == name && toks[i + 1].first.type == KtTokens.COLON) break
            i++
        }
        if (i + 1 >= toks.size) return null
        i += 2
        // The type, up to `=` (a default), `,` or `)` (none), at bracket depth 0.
        val typeStart = i
        fun typeText(end: Int): String = if (end <= typeStart) "" else src.substring(toks[typeStart].second, toks[end - 1].second + toks[end - 1].first.text.length)
            .replace(Regex("\\s+"), " ")
        depth = 0
        while (i < toks.size) {
            val t = toks[i].first.type
            when (t) {
                KtTokens.LPAR, KtTokens.LBRACKET, KtTokens.LBRACE, KtTokens.LT -> depth++
                KtTokens.RPAR, KtTokens.RBRACKET, KtTokens.RBRACE, KtTokens.GT -> { if (depth == 0) return Param(typeText(i), emptyList()); depth-- }
                KtTokens.COMMA -> if (depth == 0) return Param(typeText(i), emptyList())
                KtTokens.EQ -> if (depth == 0) break
            }
            i++
        }
        val type = typeText(i)
        if (i >= toks.size) return Param(type, emptyList())
        i++
        // The default expression, up to `,` or the closing `)` at depth 0.
        val out = ArrayList<Token>()
        depth = 0
        while (i < toks.size) {
            val tok = toks[i].first
            when (tok.type) {
                KtTokens.LPAR, KtTokens.LBRACKET, KtTokens.LBRACE -> depth++
                KtTokens.RPAR, KtTokens.RBRACKET, KtTokens.RBRACE -> { if (depth == 0) return Param(type, out); depth-- }
                KtTokens.COMMA -> if (depth == 0) return Param(type, out)
            }
            out.add(tok)
            i++
        }
        return Param(type, out)
    }

    /**
     * The integer argument of enum entry [entry] declared at or after [line] of [src] (`Low(1)`,
     * `High(-2)`): an Int enum's wire value. Null when the entry has no single integer literal argument.
     */
    public fun enumEntryInt(src: String, line: Int, entry: String): Int? {
        var off = 0
        repeat(line - 1) { off = src.indexOf('\n', off) + 1 }
        val toks = tokens(src, off).map { it.first }
        var i = 0
        while (i < toks.size && !(toks[i].type == KtTokens.IDENTIFIER && toks[i].text.removeSurrounding("`") == entry)) i++
        if (i + 2 >= toks.size || toks[i + 1].type != KtTokens.LPAR) return null
        i += 2
        val negative = toks[i].type == KtTokens.MINUS
        if (negative) i++
        if (i + 1 >= toks.size || toks[i].type != KtTokens.INTEGER_LITERAL || toks[i + 1].type != KtTokens.RPAR) return null
        val v = numberJson(toks[i].text, false)?.toLongOrNull() ?: return null
        val signed = if (negative) -v else v
        return if (signed in Int.MIN_VALUE..Int.MAX_VALUE) signed.toInt() else null
    }

    /** The default expression as source text (for messages). */
    public fun text(tokens: List<Token>): String {
        val sb = StringBuilder()
        var prevWord = false
        for (t in tokens) {
            val word = t.text.firstOrNull()?.let { it.isLetterOrDigit() || it == '_' || it == '`' } == true
            if (sb.isNotEmpty() && word && prevWord) sb.append(' ')
            sb.append(t.text)
            prevWord = word && t.type != KtTokens.REGULAR_STRING_PART
        }
        return sb.toString()
    }

    /** The constant [tokens] spell, or null when they are not a constant (a call, a reference, a template, arithmetic...). */
    public fun constant(tokens: List<Token>): Constant? {
        if (tokens.isEmpty()) return null
        val first = tokens[0]
        if (tokens.size == 1) when (first.type) {
            KtTokens.TRUE_KEYWORD -> return Constant.Bool(true)
            KtTokens.FALSE_KEYWORD -> return Constant.Bool(false)
            KtTokens.NULL_KEYWORD -> return Constant.Null
        }
        // A number, optionally negative.
        val negative = first.type == KtTokens.MINUS
        val numberTokens = if (negative) tokens.drop(1) else tokens
        if (numberTokens.size == 1 && (numberTokens[0].type == KtTokens.INTEGER_LITERAL || numberTokens[0].type == KtTokens.FLOAT_LITERAL)) {
            val json = numberJson(numberTokens[0].text, numberTokens[0].type == KtTokens.FLOAT_LITERAL) ?: return null
            val kotlin = (if (negative) "-" else "") + numberTokens[0].text
            return Constant.Number(kotlin, if (negative && json != "0") "-$json" else json)
        }
        // A string literal: an opening quote, plain parts and escapes, a closing quote; no templates.
        if (first.type == KtTokens.OPEN_QUOTE) {
            if (tokens.last().type != KtTokens.CLOSING_QUOTE) return null
            val raw = first.text.startsWith("\"\"\"")
            val sb = StringBuilder()
            for (t in tokens.subList(1, tokens.size - 1)) when (t.type) {
                KtTokens.REGULAR_STRING_PART -> sb.append(t.text)
                KtTokens.ESCAPE_SEQUENCE -> sb.append(if (raw) t.text else unescape(t.text) ?: return null)
                else -> return null // a template ($x, ${...})
            }
            return Constant.Text(sb.toString())
        }
        // `emptyList()` or `listOf(c1, c2, ...)`: constants separated by commas, no nested lists; `emptyMap()` / `mapOf()`.
        if (tokens.size >= 3 && first.type == KtTokens.IDENTIFIER && tokens[1].type == KtTokens.LPAR && tokens.last().type == KtTokens.RPAR) {
            val inner = tokens.subList(2, tokens.size - 1)
            if (first.text == "emptyList") return if (inner.isEmpty()) Constant.Items(emptyList()) else null
            if (first.text == "emptyMap" || first.text == "mapOf") return if (inner.isEmpty()) Constant.EmptyMap else null
            if (first.text != "listOf") return null
            if (inner.isEmpty()) return Constant.Items(emptyList())
            val values = ArrayList<Constant>()
            var start = 0
            for (k in 0..inner.size) {
                if (k < inner.size && inner[k].type != KtTokens.COMMA) continue
                val c = constant(inner.subList(start, k)) ?: return null
                if (c is Constant.Items) return null
                values.add(c)
                start = k + 1
            }
            return Constant.Items(values)
        }
        // A name: identifiers joined by dots.
        val segments = ArrayList<String>()
        for ((k, t) in tokens.withIndex()) {
            if (k % 2 == 0) { if (t.type != KtTokens.IDENTIFIER) return null; segments.add(t.text.removeSurrounding("`")) }
            else if (t.type != KtTokens.DOT) return null
        }
        return if (tokens.size % 2 == 1) Constant.Name(segments) else null
    }

    private fun unescape(e: String): String? = when {
        e.startsWith("\\u") && e.length == 6 -> e.substring(2).toIntOrNull(16)?.toChar()?.toString()
        e == "\\t" -> "\t"; e == "\\b" -> "\b"; e == "\\n" -> "\n"; e == "\\r" -> "\r"
        e == "\\'" -> "'"; e == "\\\"" -> "\""; e == "\\\\" -> "\\"; e == "\\$" -> "$"
        else -> null
    }

    /** A Kotlin number literal (`5`, `2.5f`, `3L`, `1_000`, `0x1F`, `0b101`, `1e3`) as a JSON number, or null. */
    public fun numberJson(literal: String, isFloat: Boolean): String? {
        val t = literal.replace("_", "")
        val d: Double = if (isFloat) {
            t.trimEnd('f', 'F').toDoubleOrNull() ?: return null
        } else {
            val body = t.trimEnd('L', 'l')
            if (body.endsWith("u") || body.endsWith("U")) return null // unsigned: not an OpenUI number type
            when {
                body.startsWith("0x") || body.startsWith("0X") -> body.substring(2).toLongOrNull(16)?.toDouble()
                body.startsWith("0b") || body.startsWith("0B") -> body.substring(2).toLongOrNull(2)?.toDouble()
                else -> body.toLongOrNull()?.toDouble()
            } ?: return null
        }
        if (!d.isFinite()) return null
        return if (d == Math.floor(d) && kotlin.math.abs(d) < 1e15) d.toLong().toString() else d.toString()
    }

    /**
     * The enum entry a name names when [entries] has it (`Tone.Neutral`, `Neutral`, `a.b.Tone.Neutral`, and for an
     * enum nested in a class `Outer.Tone.Neutral`: any trailing part of the qualified name), or null.
     */
    public fun enumEntry(name: Constant.Name, enumName: String, enumQualifiedName: String, entries: Collection<String>): String? {
        val last = name.segments.last()
        if (last !in entries) return null
        val prefix = name.segments.dropLast(1).joinToString(".")
        return if (prefix.isEmpty() || prefix == enumName || enumQualifiedName == prefix || enumQualifiedName.endsWith(".$prefix")) last else null
    }

    /** A Kotlin string literal for [s]. */
    public fun literal(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) when (c) {
            '\\' -> sb.append("\\\\"); '"' -> sb.append("\\\""); '$' -> sb.append("\\$")
            '\n' -> sb.append("\\n"); '\r' -> sb.append("\\r"); '\t' -> sb.append("\\t"); '\b' -> sb.append("\\b")
            else -> if (c < ' ') sb.append("\\u%04x".format(c.code)) else sb.append(c)
        }
        return sb.append('"').toString()
    }
}
