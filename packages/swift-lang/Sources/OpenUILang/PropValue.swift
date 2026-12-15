// Native only: the value model. One value model with identity, own properties only.

/// Who built a container. Only values the library built (`program`) follow lang-core's shape rules
/// (an `{type: "element", ...}` object is an element, `{steps: [...]}` a plan, `{k: "Num", ...}` an
/// AST). Values a host built (`host`: state passed in, query results, function returns, decoded
/// JSON) are inert data (deviation 2 in Provenance.swift).
enum Origin: Sendable { case program, host }

/// A value at the evaluation boundary (lang-core's `unknown` values). Closed: every case is listed in
/// `Kind`. Containers are immutable classes, so JavaScript reference identity survives the store, the
/// evaluation context and the returned tree (`$a == $a` is true).
public struct PropValue: Sendable, Hashable, CustomStringConvertible {
    enum Storage: Sendable {
        /// JavaScript `undefined`: reads as `.null`; an object key holding it is dropped by `json()`.
        case undefined
        case null
        case bool(Bool)
        case number(Double)
        case string(LangText)
        case array(PropArray)
        case object(PropObject)
        case element(ElementNode)
        case plan(ActionPlan)
        case binding(ReactiveAssign)
        /// A runtime expression kept for the evaluator (lang-core keeps the AST object in place).
        case expression(ASTNode)
    }
    let storage: Storage
    init(storage: Storage) { self.storage = storage }

    /// The public view of a value. `O(1)`, except that a runtime expression left in an unevaluated
    /// tree reads as lang-core's AST data object.
    @frozen public enum Kind: Sendable {
        case null
        case bool(Bool)
        case number(Double)
        case string(LangText)
        case array(PropArray)
        case object(PropObject)
        case element(ElementNode)
        case action(ActionPlan)
        case binding(ReactiveAssign)
    }

    /// Wraps a host value. Containers keep the origin they were built with (public initializers build
    /// host data, which is never read as an element, plan, binding or expression by its shape).
    public init(_ kind: Kind) {
        switch kind {
        case .null: storage = .null
        case .bool(let b): storage = .bool(b)
        case .number(let n): storage = .number(n)
        case .string(let s): storage = .string(s)
        case .array(let a): storage = .array(a)
        case .object(let o): storage = .object(o)
        case .element(let e): storage = .element(e)
        case .action(let p): storage = .plan(p)
        case .binding(let b): storage = .binding(b)
        }
    }

    public var kind: Kind {
        switch storage {
        case .undefined, .null: return .null
        case .bool(let b): return .bool(b)
        case .number(let n): return .number(n)
        case .string(let s): return .string(s)
        case .array(let a): return .array(a)
        case .object(let o): return .object(o)
        case .element(let e): return .element(e)
        case .plan(let p): return .action(p)
        case .binding(let b): return .binding(b)
        case .expression(let n): return .object(n.astData())
        }
    }

    public static let null = PropValue(storage: .null)
    static let undefined = PropValue(storage: .undefined)
    public static func string(_ s: String) -> PropValue { PropValue(storage: .string(LangText(s))) }
    static func text(_ s: LangText) -> PropValue { PropValue(storage: .string(s)) }
    public static func number(_ n: Double) -> PropValue { PropValue(storage: .number(n)) }
    public static func bool(_ b: Bool) -> PropValue { PropValue(storage: .bool(b)) }
    /// Host data (inert).
    public static func list(_ items: [PropValue]) -> PropValue { PropValue(storage: .array(PropArray(items: items, origin: .host))) }
    /// Host data (inert); later duplicate keys replace earlier ones.
    public static func record(_ pairs: [(String, PropValue)]) -> PropValue { PropValue(storage: .object(PropObject(pairs))) }
    static func array(_ items: [PropValue], fixedPositions: Bool = false) -> PropValue {
        PropValue(storage: .array(PropArray(items: items, origin: .program, fixedPositions: fixedPositions)))
    }
    static func object(_ o: PropObject) -> PropValue { PropValue(storage: .object(o)) }

    /// Nesting height: 0 for a scalar, one more than the tallest child for a container. Stored at
    /// construction, so reading it is `O(1)`.
    var height: Int {
        switch storage {
        case .array(let a): return a.height
        case .object(let o): return o.height
        case .element(let e): return e.height
        case .plan(let p): return p.height
        case .binding(let b): return 1 + b.expr.height
        case .expression(let n): return n.height
        default: return 0
        }
    }
    /// `== null` in JavaScript (null or undefined).
    var isNullish: Bool {
        switch storage { case .undefined, .null: return true; default: return false }
    }
    /// A program-built array or plain object (not element-, plan- or AST-shaped data).
    var isSharedData: Bool {
        switch storage {
        case .array(let a): return a.origin == .program
        case .object(let o): return o.origin == .program && !isASTNode && o.get("type") == nil && o.get("steps") == nil && o.get("__reactive") == nil
        default: return false
        }
    }
    var containerObject: AnyObject? {
        switch storage {
        case .array(let a): return a
        case .object(let o): return o
        case .element(let e): return e
        default: return nil
        }
    }
    /// The identity of an array, object or element (nil for other values).
    var containerIdentity: ObjectIdentifier? { containerObject.map(ObjectIdentifier.init) }
    var isNull: Bool { if case .null = storage { return true }; return false }
    var isScalar: Bool {
        switch storage { case .null, .bool, .number, .string: return true; default: return false }
    }
    var isUndefined: Bool { if case .undefined = storage { return true }; return false }
    /// JavaScript `undefined` (a read of a missing member): `kind` reports it as `.null`, and `json()`
    /// drops an object key holding it, as `JSON.stringify` does.
    public var isAbsent: Bool { isUndefined }
    var stringValue: LangText? { if case .string(let s) = storage { return s }; return nil }
    var arrayValue: PropArray? { if case .array(let a) = storage { return a }; return nil }
    var objectValue: PropObject? { if case .object(let o) = storage { return o }; return nil }
    var elementValue: ElementNode? { if case .element(let e) = storage { return e }; return nil }

    public var description: String { json().string }

    public static func == (a: PropValue, b: PropValue) -> Bool { structurallyEqual(a, b) }
    public func hash(into hasher: inout Hasher) { shallowHash(into: &hasher) }
}

/// An immutable array (identity is JavaScript's reference identity).
public final class PropArray: Sendable, Hashable {
    public let items: [PropValue]
    let height: Int
    let origin: Origin
    /// Only a literal layout array has stable slots. Expression results (including @Each) can reorder.
    let fixedPositions: Bool
    init(items: [PropValue], origin: Origin, fixedPositions: Bool = false) {
        self.fixedPositions = fixedPositions
        var h = 0
        for item in items { let x = item.height; if x > h { h = x } }
        self.items = items; self.height = h + 1; self.origin = origin
    }
    public var count: Int { items.count }
    public static func == (a: PropArray, b: PropArray) -> Bool { PropValue.structurallyEqual(PropValue(storage: .array(a)), PropValue(storage: .array(b))) }
    public func hash(into hasher: inout Hasher) { hasher.combine(items.count) }
}

/// An immutable object with JavaScript key order (array-index keys first, ascending, then insertion
/// order). Reads are own-property reads; there is no prototype.
public final class PropObject: Sendable, Hashable {
    /// The own keys, in JavaScript order.
    public let keys: [String]
    let values: [PropValue]
    private let positions: [String: Int]
    let height: Int
    let origin: Origin

    /// Host data: later duplicates replace earlier ones, as in JavaScript.
    public convenience init(_ pairs: [(String, PropValue)]) {
        var b = ObjectBuilder()
        for (k, v) in pairs { b.set(k, v) }
        self.init(builder: b, origin: .host)
    }
    init(builder b: ObjectBuilder, origin: Origin) {
        if !b.hasIndexKeys { keys = b.otherKeys; values = b.otherValues } else { (keys, values) = b.ordered() }
        self.origin = origin
        if keys.count > ObjectBuilder.linearLimit {
            var p: [String: Int] = [:]
            p.reserveCapacity(keys.count)
            for (i, key) in keys.enumerated() { p[key] = i }
            positions = p
        } else { positions = [:] }
        var h = 0
        for x in values { let y = x.height; if y > h { h = y } }
        height = h + 1
    }
    public static let empty = PropObject(builder: ObjectBuilder(), origin: .program)

    public var count: Int { keys.count }
    /// The own value for `key`, or nil when there is no such key. A key holding `undefined` returns a
    /// value whose `kind` is `.null` and `isAbsent` is true (`JSON.stringify` drops such keys).
    public subscript(key: String) -> PropValue? { self.get(key) }
    /// The own entries in JavaScript order, `undefined` ones included (check `isAbsent`).
    public var entries: [(key: String, value: PropValue)] { zip(keys, values).map { ($0, $1) } }
    public var isEmpty: Bool { keys.isEmpty }
    /// The stored value, `undefined` included.
    func get(_ key: String) -> PropValue? {
        if keys.count <= ObjectBuilder.linearLimit {
            for i in 0..<keys.count where keys[i] == key { return values[i] }
            return nil
        }
        return positions[key].map { values[$0] }
    }
    func has(_ key: String) -> Bool { get(key) != nil }
    var pairs: Zip2Sequence<[String], [PropValue]> { zip(keys, values) }
    func builder() -> ObjectBuilder { ObjectBuilder(self) }
    public static func == (a: PropObject, b: PropObject) -> Bool { PropValue.structurallyEqual(PropValue(storage: .object(a)), PropValue(storage: .object(b))) }
    public func hash(into hasher: inout Hasher) { hasher.combine(keys) }
}

/// Builds an object the way JavaScript's `o[k] = v` does: an existing key keeps its place, array-index
/// keys come first in ascending order, any other key goes last in insertion order. Index keys are kept
/// in their own list and sorted once when the object is built, so any insertion order is O(n log n).
struct ObjectBuilder {
    static let linearLimit = 8
    /// Array-index keys, kept apart (rare); sorted once when the object is built.
    private struct IndexBucket {
        var keys: [String] = []
        var numbers: [UInt64] = []
        var values: [PropValue] = []
        var sorted = true
    }
    private var index: IndexBucket?
    private(set) var otherKeys: [String] = []
    private(set) var otherValues: [PropValue] = []
    /// key -> slot: >= 0 an other-key slot, < 0 the index slot -(slot + 1). Only past `linearLimit` keys.
    private var slots: [String: Int] = [:]
    var count: Int { (index?.keys.count ?? 0) + otherKeys.count }
    var hasIndexKeys: Bool { index != nil }

    init() {}
    /// A builder holding an existing object's entries (already in JavaScript order).
    init(_ o: PropObject) {
        for (k, v) in o.pairs { set(k, v) }
    }

    @inline(__always) private func slot(_ key: String) -> Int? {
        if !slots.isEmpty { return slots[key] }
        for i in 0..<otherKeys.count where otherKeys[i] == key { return i }
        if let ix = index { for i in 0..<ix.keys.count where ix.keys[i] == key { return -(i + 1) } }
        return nil
    }
    private mutating func reindex() {
        slots.removeAll(keepingCapacity: true)
        guard count > ObjectBuilder.linearLimit else { return }
        for (i, k) in otherKeys.enumerated() { slots[k] = i }
        if let ix = index { for (i, k) in ix.keys.enumerated() { slots[k] = -(i + 1) } }
    }
    func get(_ key: String) -> PropValue? {
        guard let s = slot(key) else { return nil }
        return s >= 0 ? otherValues[s] : index!.values[-s - 1]
    }
    mutating func set(_ key: String, _ value: PropValue) {
        if let s = slot(key) {
            if s >= 0 { otherValues[s] = value } else { index!.values[-s - 1] = value }
            return
        }
        if let first = key.utf8.first, first >= 48, first <= 57, isArrayIndexKey(key) {
            let n = UInt64(key)!
            var ix = index ?? IndexBucket()
            index = nil
            if let last = ix.numbers.last, last > n { ix.sorted = false }
            ix.keys.append(key); ix.numbers.append(n); ix.values.append(value)
            index = ix
            if count > ObjectBuilder.linearLimit { if slots.isEmpty { reindex() } else { slots[key] = -ix.keys.count } }
        } else {
            otherKeys.append(key); otherValues.append(value)
            if count > ObjectBuilder.linearLimit { if slots.isEmpty { reindex() } else { slots[key] = otherKeys.count - 1 } }
        }
    }
    mutating func remove(_ key: String) {
        guard let s = slot(key) else { return }
        if s >= 0 { otherKeys.remove(at: s); otherValues.remove(at: s) }
        else { index!.keys.remove(at: -s - 1); index!.numbers.remove(at: -s - 1); index!.values.remove(at: -s - 1) }
        reindex()
    }
    /// The keys in JavaScript order.
    var keys: [String] { ordered().keys }
    func ordered() -> (keys: [String], values: [PropValue]) {
        guard let ix = index, !ix.keys.isEmpty else { return (otherKeys, otherValues) }
        var ik = ix.keys, iv = ix.values
        if !ix.sorted {
            let order = ix.numbers.indices.sorted { ix.numbers[$0] < ix.numbers[$1] }
            ik = order.map { ix.keys[$0] }; iv = order.map { ix.values[$0] }
        }
        return (ik + otherKeys, iv + otherValues)
    }
    func build(_ origin: Origin = .program) -> PropObject { PropObject(builder: self, origin: origin) }
}

/// A canonical array index ("0", "1", ... below 2^32 - 1), which JavaScript orders first.
func isArrayIndexKey(_ key: String) -> Bool {
    let u = key.utf8
    guard let first = u.first, u.count <= 10, first >= 48, first <= 57 else { return false }
    if first == 48 { return u.count == 1 }
    for c in u where c < 48 || c > 57 { return false }
    return UInt64(key)! < 4294967295
}

extension PropValue {
    /// Structural equality, iterative (values a host built can be deep). Containers compare by
    /// identity first. Expressions compare by identity. A statement used twice is one shared value,
    /// so `s1 = [s0, s0]`, `s2 = [s1, s1]`, ... is 2^n values in n lines: each pair of containers is
    /// compared once (a pair met again is already being compared), and past `maxEvaluationSteps`
    /// steps the values count as different (a caller then redraws or stores again; nothing is lost).
    static func structurallyEqual(_ a: PropValue, _ b: PropValue) -> Bool {
        var work: [(PropValue, PropValue)] = [(a, b)]
        var seen = Set<ContainerPair>()
        var steps = 0
        func firstVisit(_ p: AnyObject, _ q: AnyObject) -> Bool {
            seen.insert(ContainerPair(a: ObjectIdentifier(p), b: ObjectIdentifier(q))).inserted
        }
        while let (x, y) = work.popLast() {
            steps += 1
            if steps > maxEvaluationSteps { return false }
            switch (x.storage, y.storage) {
            case (.undefined, .undefined), (.null, .null): continue
            case (.bool(let p), .bool(let q)): if p != q { return false }
            case (.number(let p), .number(let q)): if !(p == q || (p.isNaN && q.isNaN)) { return false }
            case (.string(let p), .string(let q)): if p != q { return false }
            case (.array(let p), .array(let q)):
                if p === q || !firstVisit(p, q) { continue }
                if p.items.count != q.items.count { return false }
                for i in 0..<p.items.count { work.append((p.items[i], q.items[i])) }
            case (.object(let p), .object(let q)):
                if p === q || !firstVisit(p, q) { continue }
                if p.keys != q.keys { return false }
                for i in 0..<p.values.count { work.append((p.values[i], q.values[i])) }
            case (.element(let p), .element(let q)):
                if p === q || !firstVisit(p, q) { continue }
                if p.typeName != q.typeName || p.statementId != q.statementId || p.componentId != q.componentId
                    || p.partial != q.partial || p.hasDynamicProps != q.hasDynamicProps { return false }
                work.append((PropValue(storage: .object(p.props)), PropValue(storage: .object(q.props))))
            case (.plan(let p), .plan(let q)):
                guard p.steps.count == q.steps.count else { return false }
                for (s, t) in zip(p.steps, q.steps) {
                    guard let pairs = ActionStep.fieldsEqual(s, t) else { return false }
                    work.append(contentsOf: pairs)
                }
            case (.binding(let p), .binding(let q)): if p.target != q.target || p.expr !== q.expr { return false }
            case (.expression(let p), .expression(let q)): if p !== q { return false }
            default: return false
            }
        }
        return true
    }

    /// Two containers compared with each other.
    private struct ContainerPair: Hashable { let a: ObjectIdentifier; let b: ObjectIdentifier }

    func shallowHash(into hasher: inout Hasher) {
        switch storage {
        case .undefined: hasher.combine(0)
        case .null: hasher.combine(1)
        case .bool(let b): hasher.combine(b)
        case .number(let n): hasher.combine(n == 0 ? 0 : (n.isNaN ? Double.nan.bitPattern : n.bitPattern))
        case .string(let s): hasher.combine(s)
        case .array(let a): hasher.combine(a.items.count)
        case .object(let o): hasher.combine(o.keys)
        case .element(let e): hasher.combine(e.typeName)
        case .plan(let p): hasher.combine(p.steps.count)
        case .binding(let b): hasher.combine(b.target)
        case .expression(let n): hasher.combine(ObjectIdentifier(n))
        }
    }
}
