// lang-core parser/expressions.ts: parseExpression (Pratt). Iterative: it writes a flat build buffer
// of integers and strings (no classes), then `freeze` builds the immutable ASTNode tree top-down,
// stamping componentIds (lang-core parser.ts buildResult) and cutting anything deeper than the budget.

private let precTernary = 1, precOr = 2, precAnd = 3, precEq = 4, precCmp = 5, precAdd = 6, precMul = 7, precUnary = 8

private enum BTag { case comp, str, num, bool, null, arr, obj, ref, stateRef, binOp, unaryOp, ternary, member, index, assign }

private struct BNode {
    var tag: BTag
    var name = ""
    var text = LangText.empty
    var number = 0.0
    var children: [Int] = []
    var keys: [String] = []
    var fn = false
}

/// The parsed expression of one statement.
struct ParsedExpression {
    let node: ASTNode
    /// Part of the expression was deeper than `nestingLimit` and was replaced by null.
    let exceeded: Bool
    /// The `$state` names it reads, in first-read order (lang-core collectQueryDeps on the statement).
    let stateReads: [String]
}

/// lang-core expressions.ts: parseExpression, then freeze. `statementId` stamps componentIds the way
/// lang-core's buildResult does (the statement's own call gets the statement's name, the nth inline
/// call `name.n`, in preorder).
func parseExpression(_ tokens: ArraySlice<Token>, statementId: String?) -> ParsedExpression {
    var parser = ExpressionBuilder(tokens: tokens)
    let root = parser.parse()
    return parser.freeze(root, statementId: statementId)
}

private struct ExpressionBuilder {
    let tokens: ArraySlice<Token>
    var pos: Int
    var buffer: [BNode] = []
    static let eofToken = Token(.eof)

    init(tokens: ArraySlice<Token>) { self.tokens = tokens; pos = tokens.startIndex }

    var cur: Token { pos < tokens.endIndex ? tokens[pos] : ExpressionBuilder.eofToken }
    func peekKind(_ offset: Int) -> TokenKind { pos + offset < tokens.endIndex ? tokens[pos + offset].kind : .eof }
    mutating func adv() -> Token { let t = cur; pos += 1; return t }
    mutating func eat(_ k: TokenKind) { if cur.kind == k { pos += 1 } }
    mutating func add(_ n: BNode) -> Int { buffer.append(n); return buffer.count - 1 }

    func infixPrec(_ k: TokenKind) -> Int {
        switch k {
        case .question: return precTernary
        case .or: return precOr
        case .and: return precAnd
        case .eqEq, .notEq: return precEq
        case .greater, .less, .greaterEq, .lessEq: return precCmp
        case .plus, .minus: return precAdd
        case .star, .slash, .percent: return precMul
        case .dot, .lBrack: return 9
        default: return 0
        }
    }

    private struct ListFrame { var tag: BTag; var name: String; var fn: Bool; var items: [Int] = []; var keys: [String] = [] }
    private enum Task {
        case expr(Int)
        case infix(Int)
        case binary(String, Int)
        case ternaryThen(Int)
        case ternaryElse(Int)
        case index(Int)
        case unary(String)
        case assign(String)
        case group
        case listNext
        case listItem
    }

    /// The field name after `.` or an object key: identifiers, strings and numbers as written,
    /// `$name` without the `$`, anything else "?" (the token is consumed).
    mutating func fieldName() -> String {
        let t = adv()
        switch t.kind {
        case .ident, .type: return t.name
        case .str: return t.text.string
        case .num: return jsNumberString(t.number)
        case .stateVar: return String(t.name.dropFirst())
        default: return "?"
        }
    }

    mutating func parse() -> Int {
        var tasks: [Task] = [.expr(0)]
        var values: [Int] = []
        var lists: [ListFrame] = []
        func pop() -> Int { values.popLast()! }
        while let task = tasks.popLast() {
            switch task {
            case .expr(let minPrec):
                tasks.append(.infix(minPrec))
                let tok = cur
                switch tok.kind {
                case .str: pos += 1; var n = BNode(tag: .str); n.text = tok.text; values.append(add(n))
                case .num: pos += 1; var n = BNode(tag: .num); n.number = tok.number; values.append(add(n))
                case .trueKw, .falseKw: pos += 1; var n = BNode(tag: .bool); n.number = tok.kind == .trueKw ? 1 : 0; values.append(add(n))
                case .nullKw: pos += 1; values.append(add(BNode(tag: .null)))
                case .lBrack: pos += 1; lists.append(ListFrame(tag: .arr, name: "", fn: false)); tasks.append(.listNext)
                case .lBrace: pos += 1; lists.append(ListFrame(tag: .obj, name: "", fn: false)); tasks.append(.listNext)
                case .stateVar:
                    pos += 1
                    if cur.kind == .equals { pos += 1; tasks.append(.assign(tok.name)); tasks.append(.expr(0)) }
                    else { var n = BNode(tag: .stateRef); n.name = tok.name; values.append(add(n)) }
                case .type:
                    // Built-ins require the @ prefix; only Action is exempt.
                    if peekKind(1) == .lParen && (!isBuiltin(tok.name) || tok.name == "Action") {
                        pos += 2; lists.append(ListFrame(tag: .comp, name: tok.name, fn: false)); tasks.append(.listNext)
                    } else { pos += 1; var n = BNode(tag: .ref); n.name = tok.name; values.append(add(n)) }
                case .builtinCall:
                    if peekKind(1) == .lParen {
                        pos += 2; lists.append(ListFrame(tag: .comp, name: tok.name, fn: !isBuiltin(tok.name))); tasks.append(.listNext)
                    } else { pos += 1; var n = BNode(tag: .ref); n.name = tok.name; values.append(add(n)) }
                case .ident: pos += 1; var n = BNode(tag: .ref); n.name = tok.name; values.append(add(n))
                case .not: pos += 1; tasks.append(.unary("!")); tasks.append(.expr(precUnary))
                case .minus: pos += 1; tasks.append(.unary("-")); tasks.append(.expr(precUnary))
                case .lParen: pos += 1; tasks.append(.group); tasks.append(.expr(0))
                default: pos += 1; values.append(add(BNode(tag: .null)))
                }
            case .infix(let minPrec):
                let k = cur.kind
                guard infixPrec(k) > minPrec else { continue }
                pos += 1
                switch k {
                case .question: tasks.append(.ternaryThen(minPrec)); tasks.append(.expr(0))
                case .dot:
                    let left = pop()
                    var n = BNode(tag: .member); n.name = fieldName(); n.children = [left]
                    values.append(add(n)); tasks.append(.infix(minPrec))
                case .lBrack: tasks.append(.index(minPrec)); tasks.append(.expr(0))
                default:
                    let (op, prec) = binaryOperator(k)
                    tasks.append(.binary(op, minPrec)); tasks.append(.expr(prec))
                }
            case .binary(let op, let minPrec):
                let right = pop(), left = pop()
                var n = BNode(tag: .binOp); n.name = op; n.children = [left, right]
                values.append(add(n)); tasks.append(.infix(minPrec))
            case .ternaryThen(let minPrec):
                eat(.colon); tasks.append(.ternaryElse(minPrec)); tasks.append(.expr(0))
            case .ternaryElse(let minPrec):
                let els = pop(), then = pop(), cond = pop()
                var n = BNode(tag: .ternary); n.children = [cond, then, els]
                values.append(add(n)); tasks.append(.infix(minPrec))
            case .index(let minPrec):
                let index = pop(), obj = pop()
                eat(.rBrack)
                var n = BNode(tag: .index); n.children = [obj, index]
                values.append(add(n)); tasks.append(.infix(minPrec))
            case .unary(let op):
                var n = BNode(tag: .unaryOp); n.name = op; n.children = [pop()]
                values.append(add(n))
            case .assign(let name):
                var n = BNode(tag: .assign); n.name = name; n.children = [pop()]
                values.append(add(n))
            case .group: eat(.rParen)
            case .listNext:
                // Read only the tag here: holding the frame would copy its lists on every item.
                let tag = lists[lists.count - 1].tag
                let closing: TokenKind = tag == .comp ? .rParen : (tag == .arr ? .rBrack : .rBrace)
                if cur.kind == closing || cur.kind == .eof {
                    eat(closing)
                    let frame = lists.removeLast()
                    var n = BNode(tag: frame.tag); n.name = frame.name; n.fn = frame.fn
                    n.children = frame.items; n.keys = frame.keys
                    values.append(add(n))
                } else {
                    if tag == .obj {
                        let key = fieldName()
                        eat(.colon)
                        lists[lists.count - 1].keys.append(key)
                    }
                    tasks.append(.listItem); tasks.append(.expr(0))
                }
            case .listItem:
                lists[lists.count - 1].items.append(pop())
                if cur.kind == .comma { pos += 1 }
                tasks.append(.listNext)
            }
        }
        return values.last ?? add(BNode(tag: .null))
    }

    func binaryOperator(_ k: TokenKind) -> (String, Int) {
        switch k {
        case .plus: return ("+", precAdd)
        case .minus: return ("-", precAdd)
        case .star: return ("*", precMul)
        case .slash: return ("/", precMul)
        case .percent: return ("%", precMul)
        case .eqEq: return ("==", precEq)
        case .notEq: return ("!=", precEq)
        case .greater: return (">", precCmp)
        case .less: return ("<", precCmp)
        case .greaterEq: return (">=", precCmp)
        case .lessEq: return ("<=", precCmp)
        case .and: return ("&&", precAnd)
        default: return ("||", precOr)
        }
    }

    /// Builds the immutable tree top-down, so nothing below the budget is ever materialized as classes.
    func freeze(_ root: Int, statementId: String?) -> ParsedExpression {
        var order: [Int] = []
        var depthOf: [Int: Int] = [:]
        var componentIds: [Int: String] = [:]
        var exceeded = false
        var counter = 0
        var reads: [String] = [], seenReads = Set<String>()
        var work: [(Int, Int)] = [(root, 0)]
        while let (i, d) = work.popLast() {
            order.append(i)
            depthOf[i] = d
            if d >= nestingLimit - 1 { exceeded = true; continue }
            let n = buffer[i]
            if n.tag == .stateRef && seenReads.insert(n.name).inserted { reads.append(n.name) }
            if n.tag == .comp && !n.fn && !isBuiltin(n.name) && !isReservedCall(n.name), let id = statementId {
                if i == root { componentIds[i] = id } else { componentIds[i] = "\(id).\(counter)"; counter += 1 }
            }
            for c in n.children.reversed() { work.append((c, d + 1)) }
        }
        var frozen: [Int: ASTNode] = [:]
        for i in order.reversed() {
            if depthOf[i]! >= nestingLimit - 1 { frozen[i] = .null; continue }
            let n = buffer[i]
            let kids = n.children.map { frozen[$0]! }
            let kind: ASTNode.Kind
            switch n.tag {
            case .comp: kind = .comp(CallNode(name: n.name, args: kids, isFunctionCall: n.fn, componentId: componentIds[i]))
            case .str: kind = .str(n.text)
            case .num: kind = .num(n.number)
            case .bool: kind = .bool(n.number == 1)
            case .null: kind = .null
            case .arr: kind = .arr(kids)
            case .obj: kind = .obj(Array(zip(n.keys, kids)))
            case .ref: kind = .ref(n.name)
            case .stateRef: kind = .stateRef(n.name)
            case .binOp: kind = .binOp(n.name, kids[0], kids[1])
            case .unaryOp: kind = .unaryOp(n.name, kids[0])
            case .ternary: kind = .ternary(kids[0], kids[1], kids[2])
            case .member: kind = .member(kids[0], n.name)
            case .index: kind = .index(kids[0], kids[1])
            case .assign: kind = .assign(n.name, kids[0])
            }
            frozen[i] = n.tag == .null ? .null : ASTNode(kind)
        }
        return ParsedExpression(node: frozen[root]!, exceeded: exceeded, stateReads: reads)
    }
}
