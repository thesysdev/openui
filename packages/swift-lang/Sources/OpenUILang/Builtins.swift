import Foundation

// lang-core parser/builtins.ts: BUILTINS (Count ... Each), ACTION_STEPS, BUILTIN_CALLS, isBuiltin,
// isStep, isReservedCall, toNumber (in JSCoercion.swift), resolveField.

/// lang-core `CallDef`: a callable's kind and parameters.
struct CallDef: Sendable {
    enum Kind: Sendable { case function, action }
    let kind: Kind
    let params: [ParamDef]
    /// Built-ins coerce their args: the runtime maps them by name, unvalidated.
    let builtin: Bool
    /// Lazy built-ins (@Each, Action, @Run, @Set, @Reset) get their args unevaluated.
    let lazy: Bool
    /// A library function's or action's params schema, and a function's `returns` schema.
    let schema: PropObject?
    let returns: PropValue?
    /// The schema's `required` names.
    let required: Set<String>

    init(kind: Kind, params: [ParamDef], builtin: Bool, lazy: Bool, schema: PropObject?, returns: PropValue?) {
        self.kind = kind; self.params = params; self.builtin = builtin; self.lazy = lazy
        self.schema = schema; self.returns = returns
        required = Set(schema?.get("required")?.arrayValue?.items.compactMap { $0.stringValue?.string } ?? [])
    }
}

private func builtinDef(_ kind: CallDef.Kind, _ names: [String], lazy: Bool = false) -> CallDef {
    CallDef(kind: kind, params: names.map { ParamDef(name: $0, required: false, defaultValue: nil, schema: nil) },
            builtin: true, lazy: lazy, schema: nil, returns: nil)
}

/// lang-core builtins.ts: BUILTIN_CALLS (the built-in functions, steps and Action, in prompt order).
let builtinCalls: [String: CallDef] = [
    "Count": builtinDef(.function, ["array"]),
    "First": builtinDef(.function, ["array"]),
    "Last": builtinDef(.function, ["array"]),
    "Sum": builtinDef(.function, ["numbers"]),
    "Avg": builtinDef(.function, ["numbers"]),
    "Min": builtinDef(.function, ["numbers"]),
    "Max": builtinDef(.function, ["numbers"]),
    "Sort": builtinDef(.function, ["array", "field", "direction"]),
    "Filter": builtinDef(.function, ["array", "field", "operator", "value"]),
    "Round": builtinDef(.function, ["number", "decimals"]),
    "Abs": builtinDef(.function, ["number"]),
    "Floor": builtinDef(.function, ["number"]),
    "Ceil": builtinDef(.function, ["number"]),
    "Each": builtinDef(.function, ["array", "varName", "template"], lazy: true),
    "Run": builtinDef(.action, ["ref"], lazy: true),
    "ToAssistant": builtinDef(.action, ["message", "context"]),
    "OpenUrl": builtinDef(.action, ["url"]),
    "Set": builtinDef(.action, ["variable", "value"], lazy: true),
    "Reset": builtinDef(.action, ["variable"], lazy: true),
    "Action": CallDef(kind: .action, params: [ParamDef(name: "steps", required: true, defaultValue: nil, schema: nil)],
                      builtin: true, lazy: true, schema: nil, returns: nil),
]

/// lang-core builtins.ts: isBuiltin (a built-in function, step, or Action; not a component).
func isBuiltin(_ name: String) -> Bool { builtinCalls[name] != nil }

/// lang-core builtins.ts: isStep (a built-in step or Action; the evaluator checks library actions separately).
func isStep(_ name: String) -> Bool { builtinCalls[name]?.kind == .action }

/// lang-core builtins.ts: RESERVED_CALLS / isReservedCall (Query, Mutation).
func isReservedCall(_ name: String) -> Bool { name == "Query" || name == "Mutation" }

/// A name a library function or action may not take: a built-in call or a reserved one (OpenUI's
/// library checks; the macro plugin, which cannot link this module, keeps its own copy).
package func isBuiltinOrReservedCall(_ name: String) -> Bool { isBuiltin(name) || isReservedCall(name) }

/// lang-core builtins.ts: resolveField (a dot path read with own-property reads).
func resolveField(_ value: PropValue, _ path: String) -> PropValue {
    if path.isEmpty || value.isNullish { return .undefined }
    if !path.contains(".") { return readProperty(value, path) }
    var cur = value
    for part in path.split(separator: ".", omittingEmptySubsequences: false) {
        if cur.isNullish { return .undefined }
        cur = readProperty(cur, String(part))
    }
    return cur
}

/// lang-core builtins.ts: the `fn` of each eager built-in function, on its named args.
func callBuiltinFunction(_ name: String, _ args: [String: PropValue], depth: Int, charge: (Int) -> Bool = { _ in true }) -> PropValue {
    func arg(_ k: String) -> PropValue { args[k] ?? .undefined }
    func list(_ k: String) -> [PropValue]? { arg(k).arrayValue?.items }
    func sum(_ xs: [PropValue]) -> Double { xs.reduce(0) { $0 + toNumber($1) } }
    switch name {
    case "Count": return .number(Double(list("array")?.count ?? 0))
    case "First": guard let xs = list("array") else { return .null }; return xs.first.map(orNull) ?? .null
    case "Last": guard let xs = list("array") else { return .null }; return xs.last.map(orNull) ?? .null
    case "Sum": return .number(list("numbers").map(sum) ?? 0)
    case "Avg": guard let xs = list("numbers"), !xs.isEmpty else { return .number(0) }; return .number(sum(xs) / Double(xs.count))
    case "Min", "Max":
        guard let xs = list("numbers"), !xs.isEmpty else { return .number(0) }
        var acc = toNumber(xs[0])
        for x in xs {
            let y = toNumber(x)
            if acc.isNaN || y.isNaN { acc = .nan } else { acc = name == "Min" ? Swift.min(acc, y) : Swift.max(acc, y) }
        }
        return .number(acc)
    case "Sort": return sortBuiltin(arg("array"), arg("field"), arg("direction"))
    case "Filter": return filterBuiltin(arg("array"), arg("field"), arg("operator"), arg("value"))
    case "Round":
        let d = arg("decimals").isNullish ? 0 : toNumber(arg("decimals"))
        let factor = pow(10, d)
        return elementwise(arg("number"), charge) { jsRound($0 * factor) / factor }
    case "Abs": return elementwise(arg("number"), charge) { Swift.abs($0) }
    case "Floor": return elementwise(arg("number"), charge) { $0.rounded(.down) }
    case "Ceil": return elementwise(arg("number"), charge) { $0.rounded(.up) }
    default: return .null
    }
}

private func orNull(_ v: PropValue) -> PropValue { v.isUndefined ? .null : v }

/// `Math.round`.
func jsRound(_ x: Double) -> Double {
    guard x.isFinite else { return x }
    let f = x.rounded(.down)
    let r = x - f < 0.5 ? f : f + 1
    return r == 0 && x < 0 ? -0.0 : r
}

/// lang-core builtins.ts: elementwise (a number, or each item of a list, nested lists too).
private func elementwise(_ v: PropValue, _ charge: (Int) -> Bool, _ fn: (Double) -> Double) -> PropValue {
    guard let a = v.arrayValue else { return .number(fn(toNumber(v))) }
    // A nested list is walked item by item (on the work budget; spent, the rest is null).
    guard charge(a.items.count) else { return .null }
    return .array(a.items.map { elementwise($0, charge, fn) })
}

private func isNumericForSort(_ v: PropValue) -> Bool {
    switch v.storage {
    case .number: return true
    case .string(let s): return !s.isEmpty && !jsStringToNumber(s).isNaN
    default: return false
    }
}

/// lang-core builtins.ts: Sort (stable; numeric when both sides are numeric, else localeCompare
/// in the user's locale, as JavaScript's `localeCompare` with no locale).
func sortBuiltin(_ array: PropValue, _ field: PropValue, _ direction: PropValue, locale: Locale = .current) -> PropValue {
    guard let a = array.arrayValue else { return array }
    let f = (field.isNullish ? LangText("") : field.jsString()).string
    let desc = (direction.isNullish ? "asc" : direction.jsString().string) == "desc"
    func compare(_ x: PropValue, _ y: PropValue) -> Double {
        let av = f.isEmpty ? x : resolveField(x, f), bv = f.isEmpty ? y : resolveField(y, f)
        if isNumericForSort(av) && isNumericForSort(bv) {
            let diff = toNumber(av) - toNumber(bv)
            return diff.isNaN ? 0 : (desc ? -diff : diff)
        }
        let sa = av.isNullish ? "" : av.jsString().string, sb = bv.isNullish ? "" : bv.jsString().string
        let r = sa.compare(sb, options: [], range: nil, locale: locale)
        let c: Double = r == .orderedAscending ? -1 : (r == .orderedDescending ? 1 : 0)
        return desc ? -c : c
    }
    // A list mixing numbers and text (`[9, 10, "2,500"]`) has no consistent order, so the result
    // depends on the algorithm: a short list is sorted as V8 sorts it, so it matches react-lang.
    if a.items.count < 64 { return .array(v8ShortSort(a.items, compare)) }
    return .array(stableMergeSort(a.items) { compare($0, $1) <= 0 })
}

/// V8's `Array.prototype.sort` (third_party/v8/builtins/array-sort.tq) for fewer than 64 items, where
/// TimSort is one run: `CountAndMakeRun`, then `BinaryInsertionSort` over the rest.
func v8ShortSort(_ items: [PropValue], _ compare: (PropValue, PropValue) -> Double) -> [PropValue] {
    var a = items
    let n = a.count
    guard n > 1 else { return a }
    // CountAndMakeRun(0, n): the longest ascending (or strictly descending, then reversed) prefix.
    var run = 2
    let descending = compare(a[1], a[0]) < 0
    while run < n {
        let order = compare(a[run], a[run - 1])
        if descending ? order >= 0 : order < 0 { break }
        run += 1
    }
    if descending { a[0..<run].reverse() }
    // BinaryInsertionSort(0, run, n).
    for start in run..<n {
        let pivot = a[start]
        var left = 0, right = start
        while left < right {
            let mid = left + (right - left) >> 1
            if compare(pivot, a[mid]) < 0 { right = mid } else { left = mid + 1 }
        }
        a.remove(at: start)
        a.insert(pivot, at: left)
    }
    return a
}

/// A stable bottom-up merge sort: `inOrder(a, b)` says `a` may stay before `b`. Unlike the standard
/// library's sort it needs no strict weak ordering, so an inconsistent comparator (mixed numeric and
/// text values, NaN) gives some order instead of a trap.
func stableMergeSort(_ items: [PropValue], _ inOrder: (PropValue, PropValue) -> Bool) -> [PropValue] {
    var src = items, dst = items
    var width = 1
    let n = items.count
    while width < n {
        var lo = 0
        while lo < n {
            let mid = min(lo + width, n), hi = min(lo + 2 * width, n)
            var i = lo, j = mid, k = lo
            while i < mid && j < hi {
                if inOrder(src[i], src[j]) { dst[k] = src[i]; i += 1 } else { dst[k] = src[j]; j += 1 }
                k += 1
            }
            while i < mid { dst[k] = src[i]; i += 1; k += 1 }
            while j < hi { dst[k] = src[j]; j += 1; k += 1 }
            lo = hi
        }
        swap(&src, &dst)
        width *= 2
    }
    return src
}

/// lang-core builtins.ts: Filter.
private func filterBuiltin(_ array: PropValue, _ field: PropValue, _ op: PropValue, _ value: PropValue) -> PropValue {
    guard let a = array.arrayValue else { return .array([]) }
    let f = (field.isNullish ? LangText("") : field.jsString()).string
    let o = op.isNullish ? "==" : op.jsString().string
    return .array(a.items.filter { item in
        let v = f.isEmpty ? item : resolveField(item, f)
        switch o {
        case "==": return v.looseEquals(value)
        case "!=": return !v.looseEquals(value)
        case ">": return toNumber(v) > toNumber(value)
        case "<": return toNumber(v) < toNumber(value)
        case ">=": return toNumber(v) >= toNumber(value)
        case "<=": return toNumber(v) <= toNumber(value)
        case "contains":
            let hay = v.isNullish ? [] : v.jsString().utf16, needle = value.isNullish ? [] : value.jsString().utf16
            return containsUnits(hay, needle)
        default: return false
        }
    })
}

/// `String.prototype.includes` on UTF-16 code units.
/// Linear time (Knuth-Morris-Pratt), so a long needle in a long text stays O(n + m).
func containsUnits(_ a: [UInt16], _ b: [UInt16]) -> Bool {
    if b.isEmpty { return true }
    if a.count < b.count { return false }
    var fail = [Int](repeating: 0, count: b.count)
    var k = 0
    for i in 1..<b.count {
        while k > 0 && b[i] != b[k] { k = fail[k - 1] }
        if b[i] == b[k] { k += 1 }
        fail[i] = k
    }
    k = 0
    for c in a {
        while k > 0 && c != b[k] { k = fail[k - 1] }
        if c == b[k] { k += 1 }
        if k == b.count { return true }
    }
    return false
}
