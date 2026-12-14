// Native only: JavaScript number formatting and coercion (brief "Safety design" 9).

/// `Number.prototype.toString()` / `String(n)`.
func jsNumberString(_ n: Double) -> String {
    if n.isNaN { return "NaN" }
    if n == .infinity { return "Infinity" }
    if n == -.infinity { return "-Infinity" }
    if n == 0 { return "0" }
    if n == n.rounded(.towardZero) && abs(n) < 1e15 { return String(Int64(n)) }
    let raw = String(n).lowercased()
    let parts = raw.split(separator: "e")
    var mantissa = String(parts[0])
    if mantissa.hasSuffix(".0") { mantissa.removeLast(2) }
    guard parts.count == 2, let exponent = Int(parts[1]) else { return mantissa }
    if abs(n) >= 1e-6 && abs(n) < 1e21 {
        let negative = mantissa.hasPrefix("-")
        let s = negative ? String(mantissa.dropFirst()) : mantissa
        let bits = s.split(separator: ".", omittingEmptySubsequences: false)
        let digits = bits.joined()
        let point = bits[0].count + exponent
        let expanded: String
        if point <= 0 { expanded = "0." + String(repeating: "0", count: -point) + digits }
        else if point >= digits.count { expanded = digits + String(repeating: "0", count: point - digits.count) }
        else {
            let i = digits.index(digits.startIndex, offsetBy: point)
            expanded = String(digits[..<i]) + "." + String(digits[i...])
        }
        return (negative ? "-" : "") + expanded
    }
    return mantissa + "e" + (exponent >= 0 ? "+" : "") + String(exponent)
}

/// `Number(string)` (StringToNumber).
func jsStringToNumber(_ text: LangText) -> Double {
    let t = trimJS(text.utf16[...])
    if t.isEmpty { return 0 }
    let s = stringOf(t)
    switch s {
    case "Infinity", "+Infinity": return .infinity
    case "-Infinity": return -.infinity
    default: break
    }
    let u = Array(t)
    if u.count > 2 && u[0] == 48 {
        let radix: Double
        switch u[1] {
        case 120, 88: radix = 16
        case 111, 79: radix = 8
        case 98, 66: radix = 2
        default: radix = 0
        }
        if radix > 0 {
            var n = 0.0
            for c in u[2...] {
                let d: Double
                if c >= 48 && c <= 57 { d = Double(c - 48) }
                else if c >= 97 && c <= 102 { d = Double(c - 87) }
                else if c >= 65 && c <= 70 { d = Double(c - 55) }
                else { return .nan }
                if d >= radix { return .nan }
                n = n * radix + d
            }
            return n
        }
    }
    guard decimalLiteralLength(u[...]) == u.count else { return .nan }
    return Double(s) ?? .nan
}

/// Length of the longest prefix matching `[+-]?(digits[.digits?]|.digits)([eE][+-]?digits)?`, or 0.
func decimalLiteralLength(_ u: ArraySlice<UInt16>) -> Int {
    var i = u.startIndex
    if i < u.endIndex && (u[i] == 43 || u[i] == 45) { i += 1 }
    let intStart = i
    while i < u.endIndex && isDigitUnit(u[i]) { i += 1 }
    var digits = i > intStart
    if i < u.endIndex && u[i] == 46 {
        let fracStart = i + 1
        var j = fracStart
        while j < u.endIndex && isDigitUnit(u[j]) { j += 1 }
        if digits || j > fracStart { digits = true; i = j }
    }
    if !digits { return 0 }
    if i < u.endIndex && (u[i] == 101 || u[i] == 69) {
        var j = i + 1
        if j < u.endIndex && (u[j] == 43 || u[j] == 45) { j += 1 }
        let expStart = j
        while j < u.endIndex && isDigitUnit(u[j]) { j += 1 }
        if j > expStart { i = j }
    }
    return i - u.startIndex
}

/// `parseFloat(string)`: the longest numeric prefix after leading whitespace.
func jsParseFloat(_ text: LangText) -> Double {
    var t = text.utf16[...]
    while let c = t.first, isJSWhitespace(c) { t = t.dropFirst() }
    var sign = 1.0
    var body = t
    if let c = body.first, c == 43 || c == 45 { if c == 45 { sign = -1 }; body = body.dropFirst() }
    if body.starts(with: Array("Infinity".utf16)) { return sign * .infinity }
    let n = decimalLiteralLength(t)
    if n == 0 { return .nan }
    return Double(stringOf(t.prefix(n))) ?? .nan
}

extension PropValue {
    /// JavaScript truthiness.
    var truthy: Bool {
        switch storage {
        case .undefined, .null: return false
        case .bool(let b): return b
        case .number(let n): return n != 0 && !n.isNaN
        case .string(let s): return !s.isEmpty
        default: return true
        }
    }

    /// JavaScript `String(value)` (numbers as `Number.prototype.toString`, arrays joined with ",",
    /// objects "[object Object]"), for text cells and labels.
    public func toJSString() -> LangText { jsString() }

    /// `String(value)`: arrays join their items with "," (null items as ""), other objects read
    /// "[object Object]". Iterative.
    func jsString() -> LangText { jsString(limit: Int.max)! }

    /// `String(value)`, or nil once the text would pass `limit` units (a shared array joined many times).
    func jsString(limit: Int) -> LangText? {
        switch storage {
        case .string(let s): return s
        case .array: break
        default: return LangText(scalarString())
        }
        enum Piece { case value(PropValue), comma }
        var out: [UInt16] = []
        var work: [Piece] = [.value(self)]
        while let piece = work.popLast() {
            guard case .value(let v) = piece else { out.append(44); continue }
            if out.count > limit { return nil }
            switch v.storage {
            case .undefined, .null: break
            case .string(let s): out.append(contentsOf: s.utf16)
            case .array(let a):
                for (i, item) in a.items.enumerated().reversed() { work.append(.value(item)); if i > 0 { work.append(.comma) } }
            default: out.append(contentsOf: v.scalarString().utf16)
            }
        }
        return out.count > limit ? nil : LangText(utf16: out)
    }
    private func scalarString() -> String {
        switch storage {
        case .undefined: return "undefined"
        case .null: return "null"
        case .bool(let b): return b ? "true" : "false"
        case .number(let n): return jsNumberString(n)
        case .string(let s): return s.string
        default: return "[object Object]"
        }
    }

    /// `Number(value)` (ToNumber), as `==` and comparisons outside the DSL use it.
    func jsNumber() -> Double {
        switch storage {
        case .undefined: return .nan
        case .null: return 0
        case .bool(let b): return b ? 1 : 0
        case .number(let n): return n
        case .string(let s): return jsStringToNumber(s)
        default: return jsStringToNumber(jsString())
        }
    }

    /// JavaScript `typeof` group used by `==`.
    private var looseType: Int {
        switch storage {
        case .undefined, .null: return 0
        case .bool: return 1
        case .number: return 2
        case .string: return 3
        default: return 4
        }
    }

    /// JavaScript `==`. Containers compare by identity.
    func looseEquals(_ other: PropValue) -> Bool {
        var a = self, b = other
        while true {
            if a.isNullish || b.isNullish { return a.isNullish && b.isNullish }
            let ta = a.looseType, tb = b.looseType
            if ta == tb {
                switch (a.storage, b.storage) {
                case (.bool(let x), .bool(let y)): return x == y
                case (.number(let x), .number(let y)): return x == y
                case (.string(let x), .string(let y)): return x == y
                case (.array(let x), .array(let y)): return x === y
                case (.object(let x), .object(let y)): return x === y
                case (.element(let x), .element(let y)): return x === y
                case (.expression(let x), .expression(let y)): return x === y
                case (.plan(let x), .plan(let y)): return x.identity === y.identity
                case (.binding(let x), .binding(let y)): return x.identity === y.identity
                default: return false
                }
            }
            if ta == 1 { a = .number(a.jsNumber()); continue }
            if tb == 1 { b = .number(b.jsNumber()); continue }
            if (ta == 2 && tb == 3) || (ta == 3 && tb == 2) { return a.jsNumber() == b.jsNumber() }
            if ta == 4 && (tb == 2 || tb == 3) { a = .text(a.jsString()); continue }
            if tb == 4 && (ta == 2 || ta == 3) { b = .text(b.jsString()); continue }
            return false
        }
    }
}

/// lang-core parser/builtins.ts: toNumber. The DSL's coercion: a string that is not a number is 0.
func toNumber(_ v: PropValue) -> Double {
    switch v.storage {
    case .number(let n): return n
    case .string(let s): let n = jsStringToNumber(s); return n.isNaN ? 0 : n
    case .bool(let b): return b ? 1 : 0
    default: return 0
    }
}
