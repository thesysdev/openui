package com.openui.lang

/** lang-core parser/tokens.ts: `T`, the token type discriminant. */
internal enum class TokenKind {
    Newline, LParen, RParen, LBrack, RBrack, LBrace, RBrace, Comma, Colon, Equals,
    True, False, Null, EOF, Str, Num, Ident, Type, StateVar, Dot, Plus, Minus, Star, Slash, Percent,
    EqEq, NotEq, Greater, Less, GreaterEq, LessEq, And, Or, Not, Question, BuiltinCall,
}

/**
 * lang-core parser/tokens.ts: `Token[]`, stored as parallel arrays (kind, value, source offset).
 * `value` is a String for Str/Ident/Type/StateVar/BuiltinCall and a Double for Num; `start` is set
 * on identifiers, state variables, newlines and EOF (-1 elsewhere).
 */
internal class TokenList(capacity: Int) {
    private var kinds = arrayOfNulls<TokenKind>(if (capacity < 8) 8 else capacity)
    private var values = arrayOfNulls<Any>(kinds.size)
    private var starts = IntArray(kinds.size)
    var size = 0
        private set

    fun add(kind: TokenKind, value: Any?, start: Int) {
        if (size == kinds.size) {
            val n = size * 2
            kinds = kinds.copyOf(n)
            values = values.copyOf(n)
            starts = starts.copyOf(n)
        }
        kinds[size] = kind
        values[size] = value
        starts[size] = start
        size++
    }

    fun kind(i: Int): TokenKind = if (i < size) kinds[i]!! else TokenKind.EOF
    fun value(i: Int): Any? = if (i < size) values[i] else null
    fun start(i: Int): Int = starts[i]

    /** The string value (Str/Ident/Type/StateVar/BuiltinCall). */
    fun text(i: Int): String = values[i] as String

    /** `String(tok.v)` for a member or key token. */
    fun valueString(i: Int): String = when (val v = values[i]) {
        is Double -> JsCoercion.numToStr(v)
        else -> v as String
    }
}
