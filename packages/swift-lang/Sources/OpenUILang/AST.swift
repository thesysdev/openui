// lang-core parser/ast.ts: ASTNode (isRuntimeExpr is the evaluator tag switch), isASTNode, walkAST, toLiteralAST, literalValue,
// CallNode, Statement.

/// lang-core `ASTNode`: one immutable expression node. Closed: every node kind is a case of `Kind`.
/// Identity is reference identity. No node is taller than the depth budget (the freeze step and the
/// materializer cut deeper parts), so dropping a tree never recurses deeper than the budget.
public final class ASTNode: Sendable, Hashable {
    @frozen public enum Kind: Sendable {
        /// A call: component, built-in, library function, action step, Query or Mutation.
        case comp(CallNode)
        case str(LangText)
        case num(Double)
        case bool(Bool)
        case null
        case arr([ASTNode])
        case obj([(String, ASTNode)])
        /// A reference to another statement (resolved by the materializer).
        case ref(String)
        /// A placeholder for a reference that could not be resolved.
        case ph(String)
        /// `$name`.
        case stateRef(String)
        /// A reference to a Query or Mutation statement, resolved at runtime.
        case runtimeRef(String, RefType)
        case binOp(String, ASTNode, ASTNode)
        case unaryOp(String, ASTNode)
        case ternary(ASTNode, ASTNode, ASTNode)
        case member(ASTNode, String)
        case index(ASTNode, ASTNode)
        case assign(String, ASTNode)
        /// Native: a loop item substituted by `@Each`, keeping its identity and origin (deviation 3;
        /// lang-core re-mints it with `toLiteralAST`).
        case value(PropValue)
    }
    public let kind: Kind
    let height: Int
    /// The kind without payload, for cheap dispatch in deep recursive walks.
    enum Tag: UInt8, Sendable { case comp, str, num, bool, null, arr, obj, ref, ph, stateRef, runtimeRef, binOp, unaryOp, ternary, member, index, assign, value }
    let tag: Tag

    init(_ kind: Kind) {
        self.kind = kind
        switch kind {
        case .comp: tag = .comp
        case .str: tag = .str
        case .num: tag = .num
        case .bool: tag = .bool
        case .null: tag = .null
        case .arr: tag = .arr
        case .obj: tag = .obj
        case .ref: tag = .ref
        case .ph: tag = .ph
        case .stateRef: tag = .stateRef
        case .runtimeRef: tag = .runtimeRef
        case .binOp: tag = .binOp
        case .unaryOp: tag = .unaryOp
        case .ternary: tag = .ternary
        case .member: tag = .member
        case .index: tag = .index
        case .assign: tag = .assign
        case .value: tag = .value
        }
        var h = 0
        func see(_ n: ASTNode) { if n.height > h { h = n.height } }
        switch kind {
        case .comp(let c): c.args.forEach(see); c.mappedProps?.forEach { see($0.1) }
        case .arr(let els): els.forEach(see)
        case .obj(let entries): entries.forEach { see($0.1) }
        case .binOp(_, let l, let r): see(l); see(r)
        case .unaryOp(_, let o): see(o)
        case .ternary(let c, let t, let e): see(c); see(t); see(e)
        case .member(let o, _): see(o)
        case .index(let o, let i): see(o); see(i)
        case .assign(_, let v): see(v)
        case .value(let v): h = v.height
        default: break
        }
        height = h + 1
    }

    static let null = ASTNode(.null)
    static func ph(_ name: String) -> ASTNode { ASTNode(.ph(name)) }

    public static func == (a: ASTNode, b: ASTNode) -> Bool { a === b }
    public func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }

    var call: CallNode? { if case .comp(let c) = kind { return c }; return nil }

    /// The direct children, in lang-core's walk order (call args, then mapped props).
    var children: [ASTNode] {
        switch kind {
        case .comp(let c): return c.args + (c.mappedProps?.map { $0.1 } ?? [])
        case .arr(let els): return els
        case .obj(let entries): return entries.map { $0.1 }
        case .binOp(_, let l, let r): return [l, r]
        case .unaryOp(_, let o): return [o]
        case .ternary(let c, let t, let e): return [c, t, e]
        case .member(let o, _): return [o]
        case .index(let o, let i): return [o, i]
        case .assign(_, let v): return [v]
        default: return []
        }
    }

    /// lang-core ast.ts: walkAST (preorder), iterative. A subtree shared by several parents (a
    /// materialized statement used many times) is visited once; every caller collects sets or flags,
    /// so the result is the same and a shared chain stays linear.
    func walk(_ visit: (ASTNode) -> Void) {
        var work: [ASTNode] = [self]
        var seen = Set<ObjectIdentifier>()
        while let n = work.popLast() {
            if !n.children.isEmpty && !seen.insert(ObjectIdentifier(n)).inserted { continue }
            visit(n)
            work.append(contentsOf: n.children.reversed())
        }
    }
}

/// lang-core `CallNode` / the `Comp` node: `Name(args...)`.
public struct CallNode: Sendable {
    public let name: String
    public let args: [ASTNode]
    /// The args by parameter name, once the materializer mapped them (nil before).
    public let mappedProps: [(String, ASTNode)]?
    /// lang-core `fn`: an `@Name(...)` call whose name is not a built-in or action step.
    public let isFunctionCall: Bool
    /// lang-core `componentId`.
    public let componentId: String?

    init(name: String, args: [ASTNode], mappedProps: [(String, ASTNode)]? = nil, isFunctionCall: Bool = false, componentId: String? = nil) {
        self.name = name; self.args = args; self.mappedProps = mappedProps
        self.isFunctionCall = isFunctionCall; self.componentId = componentId
    }
    func with(args: [ASTNode], mappedProps: [(String, ASTNode)]?) -> CallNode {
        CallNode(name: name, args: args, mappedProps: mappedProps, isFunctionCall: isFunctionCall, componentId: componentId)
    }
}

/// lang-core ast.ts `Statement`: a typed statement, its kind known at parse time. A class, so the
/// statement tables a stream keeps per push share statements instead of copying them.
final class Statement: Sendable {
    enum Kind: Sendable { case value, state, query, mutation }
    let id: String
    let kind: Kind
    let expr: ASTNode
    /// Part of the expression was deeper than the budget and was dropped while freezing.
    let exceeded: Bool
    /// The statement reaches the end of the text (the streaming parser's pending statement).
    let pending: Bool
    /// The statement's own text needed automatic closing.
    let needsClosing: Bool
    /// The statement's source text.
    let raw: [UInt16]
    /// The `$state` names the expression reads, in first-read order (for auto-declaration).
    let stateReads: [String]

    /// The streaming parser has not parsed it yet (nothing reads it); `raw` holds its text.
    let deferred: Bool

    init(id: String, kind: Kind, expr: ASTNode, exceeded: Bool, pending: Bool, needsClosing: Bool, raw: [UInt16],
         deferred: Bool = false, stateReads: [String]? = nil) {
        self.id = id; self.kind = kind; self.expr = expr; self.exceeded = exceeded; self.pending = pending
        self.needsClosing = needsClosing; self.raw = raw; self.deferred = deferred
        self.stateReads = stateReads ?? collectQueryDeps(expr)
    }
}

/// lang-core ast.ts: AST_KINDS (the `k` values `isASTNode` accepts).
let astKinds: Set<String> = ["Comp", "Ref", "StateRef", "RuntimeRef", "BinOp", "UnaryOp", "Ternary", "Member", "Index",
                             "Assign", "Str", "Num", "Bool", "Null", "Arr", "Obj", "Ph"]

extension PropValue {
    /// lang-core ast.ts: isASTNode. A runtime expression, or a program-built object whose own `k`
    /// names an AST kind. Host data never is (deviation 2 in Provenance.swift).
    var isASTNode: Bool {
        switch storage {
        case .expression: return true
        case .object(let o):
            guard o.origin == .program, let k = o.get("k")?.stringValue else { return false }
            return astKinds.contains(k.string)
        default: return false
        }
    }
}

/// Results of a pure conversion by input identity, so a shared subtree (one statement used many times)
/// is converted once. A result whose conversion reached the depth budget is not kept.
final class IdentityMemo<T> {
    private var table: [ObjectIdentifier: (key: AnyObject, value: T)] = [:]
    /// Depth cuts met so far (a conversion that met one is not stored).
    var cuts = 0
    func get(_ key: AnyObject) -> T? { table[ObjectIdentifier(key)]?.value }
    func put(_ key: AnyObject, _ value: T) { table[ObjectIdentifier(key)] = (key, value) }
}

/// lang-core ast.ts: toLiteralAST (`{n: [1]}` -> `Obj [n: Arr [Num 1]]`). Used for validated
/// literal arguments, whose height the parser already bounded.
func toLiteralAST(_ value: PropValue, depth: Int = 0, memo: IdentityMemo<ASTNode> = IdentityMemo()) -> ASTNode {
    if depth >= nestingLimit { memo.cuts += 1; return .null }
    if let c = value.containerObject, let done = memo.get(c) { return done }
    let cuts = memo.cuts
    let out: ASTNode
    switch value.storage {
    case .undefined, .null: return .null
    case .string(let s): return ASTNode(.str(s))
    case .number(let n): return ASTNode(.num(n))
    case .bool(let b): return ASTNode(.bool(b))
    case .array(let a): out = ASTNode(.arr(a.items.map { toLiteralAST($0, depth: depth + 1, memo: memo) }))
    case .object(let o): out = ASTNode(.obj(o.pairs.map { ($0.0, toLiteralAST($0.1, depth: depth + 1, memo: memo)) }))
    case .expression(let n): return n
    default: return ASTNode(.value(value))
    }
    if cuts == memo.cuts, let c = value.containerObject { memo.put(c, out) }
    return out
}

/// lang-core ast.ts: literalValue (`Arr [Num 1]` -> `[1]`; a reference or call -> nil).
func literalValue(_ node: ASTNode, depth: Int = 0, memo: IdentityMemo<PropValue?> = IdentityMemo()) -> PropValue? {
    if depth >= nestingLimit { memo.cuts += 1; return nil }
    switch node.kind {
    case .str(let s): return .text(s)
    case .num(let n): return .number(n)
    case .bool(let b): return .bool(b)
    case .null: return .null
    case .arr, .obj:
        if let done = memo.get(node) { return done }
        let cuts = memo.cuts
        let out = literalContainer(node, depth: depth, memo: memo)
        if cuts == memo.cuts { memo.put(node, out) }
        return out
    default: return nil
    }
}

private func literalContainer(_ node: ASTNode, depth: Int, memo: IdentityMemo<PropValue?>) -> PropValue? {
    switch node.kind {
    case .arr(let els):
        var items: [PropValue] = []
        for e in els { guard let v = literalValue(e, depth: depth + 1, memo: memo) else { return nil }; items.append(v) }
        return .array(items)
    case .obj(let entries):
        var b = ObjectBuilder()
        for (k, e) in entries {
            guard let v = literalValue(e, depth: depth + 1, memo: memo) else { return nil }
            if k != "__proto__" { b.set(k, v) }
        }
        return .object(b.build())
    default: return nil
    }
}

extension ASTNode {
    /// lang-core's object form of the node (`{k: "BinOp", op, left, right}`, ...).
    func astData(memo: IdentityMemo<PropObject> = IdentityMemo()) -> PropObject {
        if let done = memo.get(self) { return done }
        let out = astDataOnce(memo)
        memo.put(self, out)
        return out
    }

    private func astDataOnce(_ memo: IdentityMemo<PropObject>) -> PropObject {
        var b = ObjectBuilder()
        func data(_ n: ASTNode) -> PropValue {
            if case .value(let v) = n.kind { return v }
            return .object(n.astData(memo: memo))
        }
        switch kind {
        case .comp(let c):
            b.set("k", .string("Comp")); b.set("name", .string(c.name)); b.set("args", .array(c.args.map(data)))
            if let m = c.mappedProps {
                var mb = ObjectBuilder()
                for (k, v) in m { mb.set(k, data(v)) }
                b.set("mappedProps", .object(mb.build()))
            }
            if c.isFunctionCall { b.set("fn", .bool(true)) }
            if let id = c.componentId { b.set("componentId", .string(id)) }
        case .str(let s): b.set("k", .string("Str")); b.set("v", .text(s))
        case .num(let n): b.set("k", .string("Num")); b.set("v", .number(n))
        case .bool(let v): b.set("k", .string("Bool")); b.set("v", .bool(v))
        case .null: b.set("k", .string("Null"))
        case .arr(let els): b.set("k", .string("Arr")); b.set("els", .array(els.map(data)))
        case .obj(let entries):
            b.set("k", .string("Obj")); b.set("entries", .array(entries.map { .array([.string($0.0), data($0.1)]) }))
        case .ref(let n): b.set("k", .string("Ref")); b.set("n", .string(n))
        case .ph(let n): b.set("k", .string("Ph")); b.set("n", .string(n))
        case .stateRef(let n): b.set("k", .string("StateRef")); b.set("n", .string(n))
        case .runtimeRef(let n, let t): b.set("k", .string("RuntimeRef")); b.set("n", .string(n)); b.set("refType", .string(t.rawValue))
        case .binOp(let op, let l, let r): b.set("k", .string("BinOp")); b.set("op", .string(op)); b.set("left", data(l)); b.set("right", data(r))
        case .unaryOp(let op, let o): b.set("k", .string("UnaryOp")); b.set("op", .string(op)); b.set("operand", data(o))
        case .ternary(let c, let t, let e): b.set("k", .string("Ternary")); b.set("cond", data(c)); b.set("then", data(t)); b.set("else", data(e))
        case .member(let o, let f): b.set("k", .string("Member")); b.set("obj", data(o)); b.set("field", .string(f))
        case .index(let o, let i): b.set("k", .string("Index")); b.set("obj", data(o)); b.set("index", data(i))
        case .assign(let t, let v): b.set("k", .string("Assign")); b.set("target", .string(t)); b.set("value", data(v))
        case .value(let v): return v.objectValue ?? ObjectBuilder().build()
        }
        return b.build()
    }

    /// Reads lang-core AST data (a program-built `{k: ...}` object) as a node, as lang-core's
    /// evaluator does when such data reaches it. Fields of the wrong type read as lang-core reads them
    /// (a missing child is `undefined`, which evaluates to undefined).
    static func fromData(_ v: PropValue, depth: Int = 0, memo: IdentityMemo<ASTNode> = IdentityMemo()) -> ASTNode {
        if depth >= nestingLimit { memo.cuts += 1; return ASTNode(.value(.undefined)) }
        guard v.isASTNode else { return ASTNode(.value(.undefined)) }
        if case .expression(let n) = v.storage { return n }
        let o = v.objectValue!
        if let done = memo.get(o) { return done }
        let cuts = memo.cuts
        let out = fromDataOnce(o, depth: depth, memo: memo)
        if cuts == memo.cuts { memo.put(o, out) }
        return out
    }

    private static func fromDataOnce(_ o: PropObject, depth: Int, memo: IdentityMemo<ASTNode>) -> ASTNode {
        func child(_ key: String) -> ASTNode { fromData(o.get(key) ?? .undefined, depth: depth + 1, memo: memo) }
        func name(_ key: String) -> String { o.get(key).map { $0.jsString().string } ?? "undefined" }
        func list(_ key: String) -> [ASTNode] { o.get(key)?.arrayValue?.items.map { fromData($0, depth: depth + 1, memo: memo) } ?? [] }
        switch o.get("k")!.stringValue!.string {
        case "Str": return o.get("v").map { ASTNode(.value($0)) } ?? ASTNode(.value(.undefined))
        case "Num": return o.get("v").map { ASTNode(.value($0)) } ?? ASTNode(.value(.undefined))
        case "Bool": return o.get("v").map { ASTNode(.value($0)) } ?? ASTNode(.value(.undefined))
        case "Null": return .null
        case "Ph": return ASTNode(.ph(name("n")))
        case "Ref": return ASTNode(.ref(name("n")))
        case "StateRef": return ASTNode(.stateRef(name("n")))
        case "RuntimeRef": return ASTNode(.runtimeRef(name("n"), o.get("refType")?.stringValue?.string == "mutation" ? .mutation : .query))
        case "Arr": return ASTNode(.arr(list("els")))
        case "Obj":
            let entries = o.get("entries")?.arrayValue?.items.map { e -> (String, ASTNode) in
                let pair = e.arrayValue?.items ?? []
                return (pair.first.map { $0.jsString().string } ?? "undefined", fromData(pair.count > 1 ? pair[1] : .undefined, depth: depth + 1, memo: memo))
            } ?? []
            return ASTNode(.obj(entries))
        case "Comp":
            var mapped: [(String, ASTNode)]? = nil
            if let m = o.get("mappedProps")?.objectValue { mapped = m.pairs.map { ($0.0, fromData($0.1, depth: depth + 1, memo: memo)) } }
            return ASTNode(.comp(CallNode(name: name("name"), args: list("args"), mappedProps: mapped,
                                          isFunctionCall: o.get("fn")?.truthy ?? false, componentId: o.get("componentId")?.stringValue?.string)))
        case "BinOp": return ASTNode(.binOp(name("op"), child("left"), child("right")))
        case "UnaryOp": return ASTNode(.unaryOp(name("op"), child("operand")))
        case "Ternary": return ASTNode(.ternary(child("cond"), child("then"), child("else")))
        case "Member": return ASTNode(.member(child("obj"), name("field")))
        case "Index": return ASTNode(.index(child("obj"), child("index")))
        case "Assign": return ASTNode(.assign(name("target"), child("value")))
        default: return ASTNode(.value(.undefined))
        }
    }
}
