package com.openui.lang

/**
 * lang-core parser/expressions.ts: parseExpression, a Pratt parser, on the nesting budget (native).
 *
 * Every recursive `parseExpr` call is charged one unit, so parser depth bounds AST height. At the
 * limit the parser does not recurse: it skips the region (to the first `,`, unmatched closer, or `:`
 * that closes no `?` skipped inside the region, all at relative bracket depth 0; or the end of the
 * statement), returns `Null` and
 * marks the statement too deep. Left-deep loops (`+`, `.`, `[ ]`) check [fits] before building each
 * node; a chain that would pass the limit becomes `Null` the same way. No AST is ever taller than
 * `NESTING_LIMIT - depth`.
 */
internal class ExpressionParser private constructor(private val tokens: TokenList) {
    private var pos = 0
    /** The statement nested past the budget somewhere. */
    var tooDeep = false
        private set

    private fun cur(): TokenKind = tokens.kind(pos)

    private fun eat(kind: TokenKind) { if (cur() == kind) pos++ }

    private fun infixPrec(kind: TokenKind): Int = when (kind) {
        TokenKind.Question -> PREC_TERNARY
        TokenKind.Or -> PREC_OR
        TokenKind.And -> PREC_AND
        TokenKind.EqEq, TokenKind.NotEq -> PREC_EQ
        TokenKind.Greater, TokenKind.Less, TokenKind.GreaterEq, TokenKind.LessEq -> PREC_CMP
        TokenKind.Plus, TokenKind.Minus -> PREC_ADD
        TokenKind.Star, TokenKind.Slash, TokenKind.Percent -> PREC_MUL
        TokenKind.Dot, TokenKind.LBrack -> PREC_MEMBER
        else -> 0
    }

    /** Skip the rest of a region at the limit, iteratively. */
    private fun cut(): AstNode {
        tooDeep = true
        var rel = 0
        // `?`s skipped at relative depth 0: their `:`s belong to the region (an else-nested chain is
        // cut whole); a `:` with none open belongs to an enclosing ternary and ends the region.
        var open = 0
        val n = tokens.size
        while (pos < n) {
            when (tokens.kind(pos)) {
                TokenKind.LParen, TokenKind.LBrack, TokenKind.LBrace -> rel++
                TokenKind.RParen, TokenKind.RBrack, TokenKind.RBrace -> { if (rel == 0) return AstNode.NULL; rel-- }
                TokenKind.Comma -> if (rel == 0) return AstNode.NULL
                TokenKind.Question -> if (rel == 0) open++
                TokenKind.Colon -> if (rel == 0) { if (open == 0) return AstNode.NULL; open-- }
                else -> {}
            }
            pos++
        }
        return AstNode.NULL
    }

    /** lang-core expressions.ts: parseExpr. */
    fun parseExpr(minPrec: Int, depth: Int): AstNode {
        if (depth >= NESTING_LIMIT) return cut()
        var left = parsePrefix(depth)
        while (true) {
            val prec = infixPrec(cur())
            if (prec <= minPrec) return left
            if (!fits(depth, left.height + 1)) return cut()
            left = parseInfix(left, depth)
        }
    }

    private fun parsePrefix(depth: Int): AstNode {
        val i = pos
        return when (tokens.kind(i)) {
            TokenKind.Str -> { pos++; AstNode.Str(tokens.text(i)) }
            TokenKind.Num -> { pos++; AstNode.Num(tokens.value(i) as Double) }
            TokenKind.True -> { pos++; AstNode.Bool(true) }
            TokenKind.False -> { pos++; AstNode.Bool(false) }
            TokenKind.Null -> { pos++; AstNode.NULL }
            TokenKind.LBrack -> parseArr(depth)
            TokenKind.LBrace -> parseObj(depth)
            TokenKind.StateVar -> parseStateVar(depth)
            TokenKind.Type -> {
                val name = tokens.text(i)
                if (tokens.kind(i + 1) == TokenKind.LParen && (!Builtins.isBuiltin(name) || name == "Action")) parseComp(depth, false)
                else { pos++; AstNode.Ref(name) }
            }
            TokenKind.BuiltinCall -> {
                if (tokens.kind(i + 1) == TokenKind.LParen) parseComp(depth, !Builtins.isBuiltin(tokens.text(i)))
                else { pos++; AstNode.Ref(tokens.text(i)) }
            }
            TokenKind.Ident -> { pos++; AstNode.Ref(tokens.text(i)) }
            TokenKind.Not -> { pos++; AstNode.UnaryOp(UnaryOperator.Not, parseExpr(PREC_UNARY, depth + 1), false) }
            TokenKind.Minus -> { pos++; AstNode.UnaryOp(UnaryOperator.Neg, parseExpr(PREC_UNARY, depth + 1), false) }
            TokenKind.LParen -> {
                pos++
                val inner = parseExpr(0, depth + 1)
                eat(TokenKind.RParen)
                inner
            }
            else -> { pos++; AstNode.NULL }
        }
    }

    private fun parseStateVar(depth: Int): AstNode {
        val name = tokens.text(pos)
        pos++
        if (cur() == TokenKind.Equals) {
            pos++
            return AstNode.Assign(name, parseExpr(0, depth + 1), false)
        }
        return AstNode.StateRef(name)
    }

    private fun binary(op: BinaryOperator, left: AstNode, prec: Int, depth: Int): AstNode {
        pos++
        return AstNode.BinOp(op, left, parseExpr(prec, depth + 1), false)
    }

    private fun parseInfix(left: AstNode, depth: Int): AstNode = when (cur()) {
        TokenKind.Plus -> binary(BinaryOperator.Add, left, PREC_ADD, depth)
        TokenKind.Minus -> binary(BinaryOperator.Sub, left, PREC_ADD, depth)
        TokenKind.Star -> binary(BinaryOperator.Mul, left, PREC_MUL, depth)
        TokenKind.Slash -> binary(BinaryOperator.Div, left, PREC_MUL, depth)
        TokenKind.Percent -> binary(BinaryOperator.Mod, left, PREC_MUL, depth)
        TokenKind.EqEq -> binary(BinaryOperator.Eq, left, PREC_EQ, depth)
        TokenKind.NotEq -> binary(BinaryOperator.Ne, left, PREC_EQ, depth)
        TokenKind.Greater -> binary(BinaryOperator.Gt, left, PREC_CMP, depth)
        TokenKind.Less -> binary(BinaryOperator.Lt, left, PREC_CMP, depth)
        TokenKind.GreaterEq -> binary(BinaryOperator.Ge, left, PREC_CMP, depth)
        TokenKind.LessEq -> binary(BinaryOperator.Le, left, PREC_CMP, depth)
        TokenKind.And -> binary(BinaryOperator.And, left, PREC_AND, depth)
        TokenKind.Or -> binary(BinaryOperator.Or, left, PREC_OR, depth)
        TokenKind.Question -> parseTernary(left, depth)
        TokenKind.Dot -> parseMember(left)
        TokenKind.LBrack -> parseIndex(left, depth)
        else -> left
    }

    private fun parseTernary(cond: AstNode, depth: Int): AstNode {
        pos++
        val then = parseExpr(0, depth + 1)
        eat(TokenKind.Colon)
        val otherwise = parseExpr(0, depth + 1)
        return AstNode.Ternary(cond, then, otherwise, false)
    }

    private fun parseMember(obj: AstNode): AstNode {
        pos++
        val i = pos
        val field = when (tokens.kind(i)) {
            TokenKind.Ident, TokenKind.Type, TokenKind.Str, TokenKind.Num -> tokens.valueString(i)
            TokenKind.StateVar -> tokens.text(i).substring(1)
            else -> "?"
        }
        pos++
        return AstNode.Member(obj, field, false)
    }

    private fun parseIndex(obj: AstNode, depth: Int): AstNode {
        pos++
        val index = parseExpr(0, depth + 1)
        eat(TokenKind.RBrack)
        return AstNode.Index(obj, index, false)
    }

    private fun parseComp(depth: Int, fn: Boolean): AstNode {
        val name = tokens.text(pos)
        pos++
        eat(TokenKind.LParen)
        val args = ArrayList<AstNode>()
        while (cur() != TokenKind.RParen && cur() != TokenKind.EOF) {
            val before = pos
            args.add(parseExpr(0, depth + 1))
            // At the limit `cut` stops at a foreign closer without consuming it; skip it, as lang-core's
            // parsePrefix does (`default: pos++`), or the loop never ends.
            if (pos == before) pos++
            if (cur() == TokenKind.Comma) pos++
        }
        eat(TokenKind.RParen)
        return AstNode.Comp(name, args.toTypedArray(), null, null, fn, null, false)
    }

    private fun parseArr(depth: Int): AstNode {
        pos++
        val els = ArrayList<AstNode>()
        while (cur() != TokenKind.RBrack && cur() != TokenKind.EOF) {
            val before = pos
            els.add(parseExpr(0, depth + 1))
            if (pos == before) pos++ // as in parseComp
            if (cur() == TokenKind.Comma) pos++
        }
        eat(TokenKind.RBrack)
        return AstNode.Arr(els.toTypedArray(), false)
    }

    private fun parseObj(depth: Int): AstNode {
        pos++
        val keys = ArrayList<String>()
        val values = ArrayList<AstNode>()
        while (cur() != TokenKind.RBrace && cur() != TokenKind.EOF) {
            val i = pos
            val key = when (tokens.kind(i)) {
                TokenKind.Ident, TokenKind.Str, TokenKind.Type, TokenKind.Num -> tokens.valueString(i)
                TokenKind.StateVar -> tokens.text(i).substring(1)
                else -> "?"
            }
            pos++
            eat(TokenKind.Colon)
            keys.add(key)
            values.add(parseExpr(0, depth + 1))
            if (cur() == TokenKind.Comma) pos++
        }
        eat(TokenKind.RBrace)
        return AstNode.Obj(keys.toTypedArray(), values.toTypedArray(), false)
    }

    companion object {
        private const val PREC_TERNARY = 1
        private const val PREC_OR = 2
        private const val PREC_AND = 3
        private const val PREC_EQ = 4
        private const val PREC_CMP = 5
        private const val PREC_ADD = 6
        private const val PREC_MUL = 7
        private const val PREC_UNARY = 8
        private const val PREC_MEMBER = 9

        class Parsed(@JvmField val expr: AstNode, @JvmField val tooDeep: Boolean)

        /** lang-core expressions.ts: parseExpression. */
        fun parseExpression(tokens: TokenList): Parsed {
            val p = ExpressionParser(tokens)
            val expr = p.parseExpr(0, 0)
            return Parsed(expr, p.tooDeep)
        }
    }
}
