// lang-core parser/tokens.ts: T (as the closed `TokenKind`) and Token.

/// lang-core `T`.
enum TokenKind: UInt8, Sendable {
    case newline, lParen, rParen, lBrack, rBrack, lBrace, rBrace, comma, colon, equals
    case trueKw, falseKw, nullKw, eof
    /// Carries `text`.
    case str
    /// Carries `number`.
    case num
    /// Lowercase identifier (a reference). Carries `name`.
    case ident
    /// PascalCase identifier (a component name or reference). Carries `name`.
    case type
    /// `$name`. Carries `name`, including the `$`.
    case stateVar
    case dot, plus, minus, star, slash, percent, eqEq, notEq, greater, less, greaterEq, lessEq, and, or, not, question
    /// `@Name`. Carries `name`, without the `@`.
    case builtinCall
}

/// lang-core `Token`.
struct Token: Sendable {
    var kind: TokenKind
    var name: String = ""
    var text: LangText = .empty
    var number: Double = 0
    /// Source offset (UTF-16) on identifiers, newlines and EOF.
    var start: Int = 0
    init(_ kind: TokenKind, start: Int = 0) { self.kind = kind; self.start = start }
}
