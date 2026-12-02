// What upstream's lib/functions/helpers.ts shares, and the JavaScript behaviour the functions
// depend on (String(x), Number(x), Math.round, String.prototype.trim, Intl's en-US numbers),
// written on the runtime's own values: an `OpenUIValue` holds lang-core's values (UTF-16 strings,
// -0, NaN), so the functions read and build those directly.
//
// Everything here lives in the `OIUFn` namespace so it never clashes with the components' code.
// Ported from openui-rs swift/OpenUINative (Functions.swift, ListFunctions.swift,
// TextFunctions.swift, DataFunctions.swift) at f6ba4c69.
import Foundation
import OpenUI
import OpenUILang

/// The functions' helpers.
enum OIUFn {
    /// helpers.ts `MAX_ITEMS`.
    static let maxItems = 10_000
}

/// An error a function throws, as upstream's `throw new Error(message)`: the call gives null.
struct OIUFunctionError: Error, CustomStringConvertible, LocalizedError {
    let description: String
    init(_ message: String) { description = message }
    var errorDescription: String? { description }
}

// MARK: JavaScript numbers

extension OIUFn {
    /// `String(n)`: shortest round-trip digits, fixed notation from 1e-6 up to 1e21.
    static func numberText(_ n: Double) -> String { OpenUIValue.number(n).toJSString().string }

    /// `Math.round`: the nearest integer, halves toward +∞ (-2.5 gives -2; -0.4 gives -0).
    static func round(_ x: Double) -> Double {
        guard x.isFinite else { return x }
        let down = x.rounded(.down)
        let up = x - down >= 0.5 ? down + 1 : down
        return up == 0 && x.sign == .minus ? -0.0 : up
    }

    /// `Math.min(a, b)`: NaN wins, and -0 is below 0.
    static func jsMin(_ a: Double, _ b: Double) -> Double {
        if a.isNaN || b.isNaN { return .nan }
        if a == 0 && b == 0 { return a.sign == .minus || b.sign == .minus ? -0.0 : 0 }
        return a < b ? a : b
    }

    /// `Math.max(a, b)`: NaN wins, and 0 is above -0.
    static func jsMax(_ a: Double, _ b: Double) -> Double {
        if a.isNaN || b.isNaN { return .nan }
        if a == 0 && b == 0 { return a.sign == .plus || b.sign == .plus ? 0 : -0.0 }
        return a > b ? a : b
    }

    /// `Math.trunc`.
    static func trunc(_ x: Double) -> Double { x.rounded(.towardZero) }

    /// helpers.ts `finite`: a finite number or a throw.
    static func finite(_ value: Double) throws -> Double {
        guard value.isFinite else { throw OIUFunctionError("result is not a finite number") }
        return value
    }

    /// Bun's `Math.pow` uses square roots for the half powers and repeated squaring for integral
    /// exponents from 0 through 1000; Darwin's `pow` can round differently on those paths.
    static func power(_ base: Double, _ exponent: Double) -> Double {
        if exponent == 0.5 { return base == 0 ? 0 : base.squareRoot() }
        if exponent == -0.5 { return base == 0 ? .infinity : 1 / base.squareRoot() }
        guard (0...1000).contains(exponent), var n = Int(exactly: exponent) else { return Foundation.pow(base, exponent) }
        var factor = base
        var product = 1.0
        while n > 0 {
            if n & 1 != 0 { product *= factor }
            n >>= 1
            factor *= factor
        }
        return product
    }

    /// `Number(x.toPrecision(12))`: rounds the exact decimal expansion once (a tie away from zero).
    static func precision12(_ value: Double) -> Double {
        guard value != 0, value.isFinite else { return value }
        let parts = String(format: "%.1074e", abs(value)).split(separator: "e")
        guard let significand = parts.first, let exponent = parts.last.flatMap({ Int($0) }) else { return value }
        let digits = significand.utf8.filter { $0 != UInt8(ascii: ".") }
        var mantissa = digits.prefix(12).reduce(Int64(0)) { $0 * 10 + Int64($1 - UInt8(ascii: "0")) }
        if let next = digits.dropFirst(12).first, next >= UInt8(ascii: "5") { mantissa += 1 }
        let rounded = Double("\(mantissa)e\(exponent - 11)") ?? abs(value)
        return value.sign == .minus ? -rounded : rounded
    }

    /// `Number(x.toFixed(places))`: rounds the exact binary value, a decimal tie away from zero.
    static func fixed(_ n: Double, places: Int) -> Double {
        guard n.isFinite, n != 0, abs(n) < 1e21 else { return n }
        let exact = String(format: "%.1074f", abs(n)).utf8
        let whole = exact.prefix { $0 != 46 }
        let fraction = exact.dropFirst(whole.count + 1)
        var digits = Array(whole) + Array(fraction.prefix(places))
        if let next = fraction.dropFirst(places).first, next >= 53 {
            var carry = true
            digits = digits.reversed().map { digit in
                guard carry else { return digit }
                carry = digit == 57
                return carry ? 48 : digit + 1
            }.reversed()
            if carry { digits.insert(49, at: 0) }
        }
        let rounded = Double(String(decoding: digits, as: UTF8.self) + "e-\(places)") ?? abs(n)
        return n < 0 ? -rounded : rounded
    }
}

// MARK: JavaScript strings

extension OIUFn {
    /// WhiteSpace and LineTerminator in ECMA-262 (what `trim` removes).
    static func isWhitespace(_ unit: UInt16) -> Bool {
        switch unit {
        case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F,
             0x3000, 0xFEFF:
            return true
        default:
            return false
        }
    }

    /// `String.prototype.trim` on UTF-16 code units.
    static func trim<C: BidirectionalCollection>(_ units: C) -> C.SubSequence where C.Element == UInt16 {
        let start = units.firstIndex { !isWhitespace($0) } ?? units.endIndex
        let end = units[start...].lastIndex { !isWhitespace($0) }.map { units.index(after: $0) } ?? start
        return units[start..<end]
    }

    /// Text from UTF-16 code units (an unpaired surrogate becomes U+FFFD).
    static func string<C: Collection>(_ units: C) -> String where C.Element == UInt16 {
        String(decoding: units, as: UTF16.self)
    }

    /// The UTF-16 code units of a string value; nil for another value.
    static func units(_ value: OpenUIValue?) -> [UInt16]? {
        guard let value, case .string(let text) = value.kind else { return nil }
        return text.utf16
    }

    /// The items of an array value; nil for another value.
    static func items(_ value: OpenUIValue?) -> [OpenUIValue]? {
        guard let value, case .array(let array) = value.kind else { return nil }
        return array.items
    }

    /// A string value from code units. The runtime builds text values from a Swift `String`, which
    /// cannot hold an unpaired surrogate, so units with one go through its JSON reader (`"\ud83d"`),
    /// which keeps them.
    static func value(_ units: [UInt16]) -> OpenUIValue {
        let text = string(units)
        if text.utf16.elementsEqual(units) { return .string(text) }
        let escaped = units.map { unit in
            let digits = String(unit, radix: 16)
            return "\\u" + String(repeating: "0", count: 4 - digits.count) + digits
        }.joined()
        return (try? OpenUIValue(json: "\"" + escaped + "\"")) ?? .string(text)
    }

    /// `String(item)`. Arrays join their items with "," (null as ""); an object is
    /// "[object Object]", or the TypeError Bun throws when its own `toString` is not a function.
    static func text(_ item: OpenUIValue) throws -> [UInt16] {
        if item.isNull { return Array("null".utf16) }
        var out: [UInt16] = []
        var work: [ArraySlice<OpenUIValue>] = [[item][...]]
        while let list = work.popLast(), let value = list.first {
            if list.startIndex > 0 { out.append(44) }
            if list.count > 1 { work.append(list.dropFirst()) }
            switch value.kind {
            case .array(let array):
                if !array.items.isEmpty { work.append(array.items[...]) }
            case .object(let object):
                guard object["toString"] == nil else { throw OIUFunctionError("No default value") }
                out.append(contentsOf: "[object Object]".utf16)
            case .null: break
            case .string(let text): out.append(contentsOf: text.utf16)
            default: out.append(contentsOf: value.toJSString().utf16)
            }
        }
        return out
    }

    /// `String(item)` for a null, boolean, number or string; nil for a container.
    static func primitiveText(_ item: OpenUIValue) -> [UInt16]? {
        switch item.kind {
        case .null: return Array("null".utf16)
        case .bool, .number: return Array(item.toJSString().utf16)
        case .string(let text): return text.utf16
        default: return nil
        }
    }

    /// `JSON.stringify(value)` for a container, with JavaScript's own key order (integer keys first,
    /// ascending; then the others in insertion order).
    static func stringify(_ value: OpenUIValue) -> [UInt16] {
        enum Step { case value(OpenUIValue), units([UInt16]) }
        var out: [UInt16] = []
        var work: [Step] = [.value(value)]
        while let step = work.popLast() {
            let current: OpenUIValue
            switch step {
            case .units(let units): out.append(contentsOf: units); continue
            case .value(let v): current = v
            }
            switch current.kind {
            case .array(let array):
                out.append(91)
                var pieces: [Step] = []
                for (i, item) in array.items.enumerated() {
                    if i > 0 { pieces.append(.units([44])) }
                    pieces.append(.value(item))
                }
                pieces.append(.units([93]))
                work.append(contentsOf: pieces.reversed())
            case .object(let object):
                out.append(123)
                var pieces: [Step] = []
                for (i, entry) in jsOrdered(object.entries).enumerated() {
                    var head: [UInt16] = i > 0 ? [44] : []
                    head.append(contentsOf: OpenUIValue.string(entry.key).json().utf16)
                    head.append(58)
                    pieces.append(.units(head))
                    pieces.append(.value(entry.value))
                }
                pieces.append(.units([125]))
                work.append(contentsOf: pieces.reversed())
            default:
                out.append(contentsOf: current.json().utf16)
            }
        }
        return out
    }

    /// A canonical array index ("0" ... "4294967294"), the keys JavaScript orders first.
    static func arrayIndex(_ name: String) -> UInt32? {
        guard let n = UInt32(name), n < UInt32.max, String(n) == name else { return nil }
        return n
    }

    /// Object entries in JavaScript's own-key order.
    static func jsOrdered<V>(_ entries: [(key: String, value: V)]) -> [(key: String, value: V)] {
        guard entries.contains(where: { arrayIndex($0.key) != nil }) else { return entries }
        let indexed = entries.enumerated().map { (offset: $0.offset, index: arrayIndex($0.element.key), entry: $0.element) }
        return indexed.sorted { a, b in
            switch (a.index, b.index) {
            case let (x?, y?): return x < y
            case (.some, nil): return true
            case (nil, .some): return false
            case (nil, nil): return a.offset < b.offset
            }
        }.map(\.entry)
    }
}

// MARK: helpers.ts

extension OIUFn {
    /// helpers.ts `toNum`: a finite number, or a non-blank string `Number()` reads as one.
    static func toNum(_ value: OpenUIValue?) -> Double? {
        guard let value else { return nil }
        if case .number(let n) = value.kind { return n.isFinite ? n : nil }
        guard let text = units(value) else { return nil }
        return numberOfString(trim(text))
    }

    /// `Number(text)` for trimmed text; nil when it is not a finite number.
    private static func numberOfString(_ trimmed: ArraySlice<UInt16>) -> Double? {
        guard let first = trimmed.first, trimmed.allSatisfy({ $0 < 128 }) else { return nil }
        let bytes = trimmed.map { UInt8($0) }
        if first == 48, let prefix = bytes.dropFirst().first {
            let bits: Int
            switch prefix {
            case 88, 120: bits = 4
            case 79, 111: bits = 3
            case 66, 98: bits = 1
            default: bits = 0
            }
            if bits > 0 {
                let digits = bytes.dropFirst(2)
                guard !digits.isEmpty else { return nil }
                // The leading significand, a guard bit and a sticky bit, for correct rounding of
                // strings longer than an integer register.
                var leading: UInt64 = 0
                var length = 0
                var sticky = false
                for byte in digits {
                    let digit: UInt8
                    switch byte {
                    case 48...57: digit = byte - 48
                    case 65...70: digit = byte - 55
                    case 97...102: digit = byte - 87
                    default: return nil
                    }
                    guard digit < 1 << bits else { return nil }
                    for shift in (0..<bits).reversed() {
                        let bit = UInt64((digit >> shift) & 1)
                        if length == 0 && bit == 0 { continue }
                        length += 1
                        if length <= 54 { leading = leading * 2 + bit } else if bit != 0 { sticky = true }
                    }
                }
                if length <= 53 { return Double(leading) }
                let roundUp = leading & 1 != 0 && (sticky || leading & 2 != 0)
                let n = Double(sign: .plus, exponent: length - 53, significand: Double((leading >> 1) + (roundUp ? 1 : 0)))
                return n.isFinite ? n : nil
            }
        }
        guard bytes.allSatisfy({ (48...57).contains($0) || [43, 45, 46, 69, 101].contains($0) }),
              let n = Double(String(decoding: bytes, as: UTF8.self)), n.isFinite else { return nil }
        return n
    }

    /// A prefix-free comparison key for helpers.ts `same`: equal keys exactly when `same` is true.
    /// Strings keep their code units, a number shares the key of its text (1 matches "1"), and
    /// object key order does not matter.
    static func key(_ value: OpenUIValue) -> [UInt16] {
        enum Part { case value(OpenUIValue), field(String) }
        var out: [UInt16] = []
        var work: [Part] = [.value(value)]
        func appendText<C: Collection>(_ text: C) where C.Element == UInt16 {
            out.append(contentsOf: String(text.count).utf16)
            out.append(58)
            out.append(contentsOf: text)
        }
        while let part = work.popLast() {
            switch part {
            case .field(let name): appendText(Array(name.utf16))
            case .value(let v):
                switch v.kind {
                case .null: out.append(110)
                case .bool(let flag): out.append(flag ? 116 : 102)
                case .number(let n): appendText(Array(numberText(n).utf16))
                case .string(let text): appendText(text.utf16)
                case .array(let array):
                    out.append(91)
                    appendText(Array(String(array.items.count).utf16))
                    work.append(contentsOf: array.items.reversed().map(Part.value))
                case .object(let object):
                    out.append(123)
                    appendText(Array(String(object.count).utf16))
                    for entry in object.entries.sorted(by: { $1.key.utf16.lexicographicallyPrecedes($0.key.utf16) }) {
                        work.append(.value(entry.value))
                        work.append(.field(entry.key))
                    }
                default:
                    // A component or an action: equal only to the same data.
                    out.append(101)
                    appendText(v.json().utf16)
                }
            }
        }
        return out
    }

    /// One segment of a dot path.
    private struct FieldSegment {
        let spelling: String
        let index: Int?

        init(_ spelling: String) {
            self.spelling = spelling
            if let i = Int(spelling), i >= 0, String(i) == spelling { index = i } else { index = nil }
        }
    }

    // Bun's String(function), observable when helpers.read finds an inherited method (Join).
    private static let objectMethods: Set<String> = [
        "toString", "toLocaleString", "valueOf", "hasOwnProperty", "propertyIsEnumerable", "isPrototypeOf",
        "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
    ]
    private static let arrayMethods: Set<String> = [
        "at", "concat", "copyWithin", "entries", "every", "fill", "filter", "find", "findIndex", "findLast",
        "findLastIndex", "flat", "flatMap", "forEach", "includes", "indexOf", "join", "keys", "lastIndexOf",
        "map", "pop", "push", "reduce", "reduceRight", "reverse", "shift", "slice", "some", "sort", "splice",
        "toReversed", "toSorted", "toSpliced", "unshift", "values", "with",
    ]

    /// The text of an inherited method, as `String(fn)` writes it.
    static func methodText(_ name: String, array: Bool) -> OpenUIValue? {
        if name == "constructor" { return .string("function \(array ? "Array" : "Object")() { [native code] }") }
        guard objectMethods.contains(name) || (array && arrayMethods.contains(name)) else { return nil }
        return .string("function \(name)() {\n    [native code]\n}")
    }

    /// helpers.ts `read(item, field)` with the path compiled once: "" is the item itself; nil is
    /// `undefined`. An equality test cannot match an inherited method; with `methods` (Join), the
    /// last segment can read one as its JavaScript source text.
    static func fieldReader(_ field: String, methods: Bool = false) -> (OpenUIValue) -> OpenUIValue? {
        if field.isEmpty { return { $0 } }
        let path = field.utf8.split(separator: 46, omittingEmptySubsequences: false).map {
            FieldSegment(String(decoding: $0, as: UTF8.self))
        }
        let objectMethod = methods ? path.last.flatMap { methodText($0.spelling, array: false) } : nil
        let arrayMethod = methods ? path.last.flatMap { methodText($0.spelling, array: true) } : nil
        return { read($0, path: path, objectMethod: objectMethod, arrayMethod: arrayMethod) }
    }

    // read() stops at primitives. Arrays have their own length and index properties. The two
    // prototype objects themselves can equal [] or {}.
    private static func read(_ item: OpenUIValue, path: [FieldSegment], objectMethod: OpenUIValue?,
                             arrayMethod: OpenUIValue?) -> OpenUIValue? {
        var value = item
        var prototype = false
        for (offset, segment) in path.enumerated() {
            let name = segment.spelling
            switch value.kind {
            case .array(let array):
                if name == "length" {
                    value = .number(Double(array.items.count))
                } else if name == "__proto__" {
                    value = prototype ? .record([]) : .list([])
                    prototype = true
                    continue
                } else if let i = segment.index, i < array.items.count {
                    value = array.items[i]
                } else {
                    return offset == path.count - 1 ? arrayMethod : nil
                }
            case .object(let object):
                if let found = object[name] {
                    value = found
                } else if name == "__proto__" {
                    value = prototype ? .null : .record([])
                    prototype = true
                    continue
                } else {
                    return offset == path.count - 1 ? objectMethod : nil
                }
            default:
                return nil
            }
            prototype = false
        }
        return value
    }
}

// MARK: Intl (en-US)

extension OIUFn {
    /// A finite number as `toLocaleString("en-US", {maximumFractionDigits: 2})` writes it.
    static func localeNumber(_ value: Double) -> String {
        let amount = FormatAmount(value, places: 2, padded: false, compact: false)
        return amount.sign + amount.text
    }

    /// Bun's en-US Intl rounds the shortest decimal representation of a finite Double; scaling or
    /// rounding the binary value first loses decimal ties.
    struct FormatAmount {
        let sign: String
        let text: String
        let abbreviated: Bool

        init(_ value: Double, places: Int, padded: Bool, compact: Bool) {
            sign = value.sign == .minus ? "-" : ""
            let shortest = String(abs(value)).split(separator: "e")
            let mantissa = shortest.first ?? ""
            let exponent = shortest.dropFirst().first.flatMap { Int($0) } ?? 0
            let point = mantissa.prefix { $0 != "." }.count + exponent
            var scale = compact ? Swift.min(4, Swift.max(0, (point - 1) / 3)) : 0
            let digits = Self.roundedDigits(mantissa, point: point - 3 * scale, places: places)
            var integer = digits.dropLast(places)
            var fraction = digits.suffix(places)
            if compact, scale < 4, integer.count > 3 {
                // Rounding carried 999… into the next magnitude.
                scale += 1
                integer = [1]
                fraction = []
            }
            if !padded {
                while fraction.last == 0 { fraction = fraction.dropLast() }
            }
            var formatted = ""
            let group = integer.count >= (compact ? 5 : 4)
            for (offset, digit) in integer.enumerated() {
                if group, offset > 0, (integer.count - offset).isMultiple(of: 3) { formatted += "," }
                formatted += String(digit)
            }
            if !fraction.isEmpty { formatted += "." + fraction.map(String.init).joined() }
            let suffix = ["", "K", "M", "B", "T"].dropFirst(scale).first ?? ""
            abbreviated = scale > 0
            text = formatted + suffix
        }

        // Keep exactly `places` digits after the point. The expanded Double has at most 309
        // integral digits or 324 leading fractional zeros, and places ≤ 10.
        private static func roundedDigits(_ mantissa: Substring, point: Int, places: Int) -> [Int] {
            let digits = Array(repeating: 0, count: Swift.max(0, 1 - point)) + mantissa.compactMap(\.wholeNumberValue)
            let keep = Swift.max(1, point) + places
            var result = Array(digits.prefix(keep))
            result.append(contentsOf: repeatElement(0, count: keep - result.count))
            if let next = digits.dropFirst(keep).first, next >= 5 {
                var nines = 0
                while result.last == 9 {
                    result.removeLast()
                    nines += 1
                }
                let incremented = (result.popLast() ?? 0) + 1
                result.append(incremented)
                result.append(contentsOf: repeatElement(0, count: nines))
            }
            return result
        }

        // The non-code prefixes in Bun's en-US ICU data. Other codes (unknown three-letter codes
        // too) print the code and a nonbreaking space.
        private static let currencySymbols = [
            "AUD": "A$", "BRL": "R$", "CAD": "CA$", "CNY": "CN¥", "EUR": "€", "GBP": "£",
            "HKD": "HK$", "ILS": "₪", "INR": "₹", "JPY": "¥", "KRW": "₩", "MXN": "MX$",
            "NZD": "NZ$", "PHP": "₱", "TWD": "NT$", "USD": "$", "VND": "₫", "XCD": "EC$",
            "XAF": "FCFA\u{a0}", "XCG": "Cg.\u{a0}", "XOF": "F\u{202f}CFA\u{a0}",
            "XPF": "CFPF\u{a0}", "XXX": "¤",
        ]

        /// text.ts `currencyCode`: a three-letter code after upper-casing, else USD.
        func currencyPrefix(_ currency: String) -> String {
            // Upper-casing can expand one scalar (ß -> SS), so check after casing.
            guard currency.unicodeScalars.prefix(4).count <= 3 else { return "$" }
            let code = currency.uppercased()
            guard code.utf8.count == 3, code.utf8.allSatisfy({ (65...90).contains($0) }) else { return "$" }
            if code == "SAR" { return abbreviated ? "⃁" : "\u{200e}⃁\u{a0}" }
            return Self.currencySymbols[code] ?? code + "\u{a0}"
        }
    }
}
