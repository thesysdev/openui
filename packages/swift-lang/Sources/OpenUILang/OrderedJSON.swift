// Native only: ordered JSON values with `JSON.parse` / `JSON.stringify` semantics. Both directions
// are iterative; decoding is limited by `nestingLimit`.

extension PropValue {
    /// Decodes JSON text (`JSON.parse`) into host data, keeping key order and exact UTF-16 strings.
    /// Nesting deeper than `nestingLimit` throws a `depth-limit` error; malformed text `parse-failed`.
    public init(json: LangText) throws(OpenUIError) {
        var reader = JSONReader(units: json.utf16)
        self = try reader.document()
    }

    /// Encodes the value as `JSON.stringify` does: `undefined` object keys are dropped, a non-finite
    /// number is `null`. Elements, plans, bindings and expressions encode as lang-core's objects.
    public func json() -> LangText {
        // A container met again (a shared subtree) is copied from its first encoding.
        enum Piece { case value(PropValue), unit(UInt16), units([UInt16]), done(AnyObject, Int) }
        var out: [UInt16] = []
        // Keyed by identity, holding the object so its address cannot be reused by a temporary one.
        var encoded: [ObjectIdentifier: (object: AnyObject, range: Range<Int>)] = [:]
        var work: [Piece] = [.value(self)]
        while let piece = work.popLast() {
            let v: PropValue
            switch piece {
            case .unit(let u): out.append(u); continue
            case .units(let t): out.append(contentsOf: t); continue
            case .done(let object, let start): encoded[ObjectIdentifier(object)] = (object, start..<out.count); continue
            case .value(let x): v = x
            }
            if let object = v.containerObject {
                if let hit = encoded[ObjectIdentifier(object)] { let copy = Array(out[hit.range]); out.append(contentsOf: copy); continue }
                work.append(.done(object, out.count))
            }
            switch v.storage {
            case .undefined, .null: out.append(contentsOf: jsonNull)
            case .bool(let b): out.append(contentsOf: b ? jsonTrue : jsonFalse)
            case .number(let n): out.append(contentsOf: (n.isFinite ? jsNumberString(n) : "null").utf16)
            case .string(let s): appendJSONQuoted(s.utf16, to: &out)
            case .array(let a):
                out.append(91)
                work.append(.unit(93))
                var i = a.items.count - 1
                while i >= 0 {
                    let item = a.items[i]
                    work.append(.value(item.isUndefined ? .null : item))
                    if i > 0 { work.append(.unit(44)) }
                    i -= 1
                }
            case .object(let o):
                out.append(123)
                work.append(.unit(125))
                var first = true
                var pieces: [Piece] = []
                for (key, item) in o.pairs where !item.isUndefined {
                    var head: [UInt16] = first ? [] : [44]
                    first = false
                    appendJSONQuoted(Array(key.utf16), to: &head)
                    head.append(58)
                    pieces.append(.units(head)); pieces.append(.value(item))
                }
                work.append(contentsOf: pieces.reversed())
            default: work.append(.value(v.asData()))
            }
        }
        return LangText(utf16: out)
    }
}

private let jsonNull = Array("null".utf16), jsonTrue = Array("true".utf16), jsonFalse = Array("false".utf16)

/// `JSON.stringify` of a string (well-formed: unpaired surrogates are escaped).
func appendJSONQuoted(_ units: [UInt16], to out: inout [UInt16]) {
    let hex = Array("0123456789abcdef".utf16)
    out.append(34)
    var i = 0
    while i < units.count {
        let c = units[i]
        switch c {
        case 34: out.append(92); out.append(34)
        case 92: out.append(92); out.append(92)
        case 8: out.append(92); out.append(98)
        case 12: out.append(92); out.append(102)
        case 10: out.append(92); out.append(110)
        case 13: out.append(92); out.append(114)
        case 9: out.append(92); out.append(116)
        default:
            var lone = false
            if c >= 0xD800 && c <= 0xDBFF {
                if i + 1 < units.count && units[i + 1] >= 0xDC00 && units[i + 1] <= 0xDFFF {
                    out.append(c); out.append(units[i + 1]); i += 2; continue
                }
                lone = true
            } else if c >= 0xDC00 && c <= 0xDFFF { lone = true }
            if c < 32 || lone {
                out.append(92); out.append(117)
                out.append(hex[Int((c >> 12) & 15)]); out.append(hex[Int((c >> 8) & 15)])
                out.append(hex[Int((c >> 4) & 15)]); out.append(hex[Int(c & 15)])
            } else { out.append(c) }
        }
        i += 1
    }
    out.append(34)
}

func jsonQuoted(_ s: String) -> String {
    var out: [UInt16] = []
    appendJSONQuoted(Array(s.utf16), to: &out)
    return stringOf(out)
}

/// `JSON.parse` of one complete string token such as `"a\n"`: its value, or nil if it is not valid JSON.
func decodeJSONStringLiteral(_ token: ArraySlice<UInt16>) -> [UInt16]? {
    var reader = JSONReader(units: Array(token))
    guard reader.peek() == 34, let s = try? reader.string(), reader.atEnd else { return nil }
    return s
}

/// An iterative JSON reader producing host values.
struct JSONReader {
    let units: [UInt16]
    var pos = 0
    init(units: [UInt16]) { self.units = units }

    var atEnd: Bool { pos >= units.count }
    func peek() -> UInt16? { pos < units.count ? units[pos] : nil }
    mutating func space() {
        while pos < units.count {
            let c = units[pos]
            if c == 32 || c == 9 || c == 10 || c == 13 { pos += 1 } else { break }
        }
    }
    func fail(_ what: String) -> OpenUIError {
        OpenUIError(source: .parser, code: .parseFailed, message: "Invalid JSON at offset \(pos): \(what)")
    }

    /// Open containers: each frame owns one slot of `arrays` or `objects`, mutated in place (no copy per item).
    private enum Frame { case array, object(String) }

    mutating func document() throws(OpenUIError) -> PropValue {
        var stack: [Frame] = []
        var arrays: [[PropValue]] = []
        var objects: [ObjectBuilder] = []
        var finished: PropValue? = nil
        valueLoop: while true {
            space()
            guard let c = peek() else { throw fail("unexpected end") }
            var value: PropValue
            if c == 123 || c == 91 {
                pos += 1
                // A decoded value is at most nestingLimit - 1 tall, so it can be read at depth 0.
                if stack.count >= nestingLimit - 1 {
                    throw OpenUIError.depthLimit(.parser, statementId: nil)
                }
                space()
                if c == 123 {
                    if peek() == 125 { pos += 1; value = PropValue(storage: .object(ObjectBuilder().build(.host))) }
                    else { let key = try objectKey(); stack.append(.object(key)); objects.append(ObjectBuilder()); continue valueLoop }
                } else {
                    if peek() == 93 { pos += 1; value = PropValue(storage: .array(PropArray(items: [], origin: .host))) }
                    else { stack.append(.array); arrays.append([]); continue valueLoop }
                }
            } else {
                value = try scalar()
            }
            // Deliver the value, then close every container that ends here.
            while true {
                guard let top = stack.popLast() else { finished = value; break valueLoop }
                space()
                guard let next = peek() else { throw fail("unterminated container") }
                pos += 1
                switch top {
                case .array:
                    arrays[arrays.count - 1].append(value)
                    if next == 44 { stack.append(.array); continue valueLoop }
                    guard next == 93 else { throw fail("expected , or ]") }
                    value = PropValue(storage: .array(PropArray(items: arrays.removeLast(), origin: .host)))
                case .object(let key):
                    objects[objects.count - 1].set(key, value)
                    if next == 44 { let k = try objectKey(); stack.append(.object(k)); continue valueLoop }
                    guard next == 125 else { throw fail("expected , or }") }
                    value = PropValue(storage: .object(objects.removeLast().build(.host)))
                }
            }
        }
        space()
        guard atEnd, let result = finished else { throw fail("trailing text") }
        return result
    }

    private mutating func objectKey() throws(OpenUIError) -> String {
        space()
        guard peek() == 34 else { throw fail("expected a key") }
        let key = try string()
        space()
        guard peek() == 58 else { throw fail("expected :") }
        pos += 1
        return stringOf(key)
    }

    private mutating func scalar() throws(OpenUIError) -> PropValue {
        let c = units[pos]
        if c == 34 { return .text(LangText(utf16: try string())) }
        if word("true") { return .bool(true) }
        if word("false") { return .bool(false) }
        if word("null") { return .null }
        let start = pos
        if peek() == 45 { pos += 1 }
        guard let d = peek(), isDigitUnit(d) else { throw fail("unexpected character") }
        if d == 48 { pos += 1 } else { while let x = peek(), isDigitUnit(x) { pos += 1 } }
        if peek() == 46 {
            pos += 1
            guard let x = peek(), isDigitUnit(x) else { throw fail("bad number") }
            while let x = peek(), isDigitUnit(x) { pos += 1 }
        }
        if let e = peek(), e == 101 || e == 69 {
            pos += 1
            if let s = peek(), s == 43 || s == 45 { pos += 1 }
            guard let x = peek(), isDigitUnit(x) else { throw fail("bad number") }
            while let x = peek(), isDigitUnit(x) { pos += 1 }
        }
        return .number(Double(stringOf(units[start..<pos])) ?? .nan)
    }

    private mutating func word(_ w: String) -> Bool {
        let u = Array(w.utf16)
        guard pos + u.count <= units.count, units[pos..<(pos + u.count)].elementsEqual(u) else { return false }
        pos += u.count
        return true
    }

    mutating func string() throws(OpenUIError) -> [UInt16] {
        pos += 1
        var out: [UInt16] = []
        while pos < units.count {
            let c = units[pos]
            pos += 1
            if c == 34 { return out }
            if c < 32 { throw fail("control character in string") }
            if c != 92 { out.append(c); continue }
            guard pos < units.count else { break }
            let e = units[pos]
            pos += 1
            switch e {
            case 34, 47, 92: out.append(e)
            case 98: out.append(8)
            case 102: out.append(12)
            case 110: out.append(10)
            case 114: out.append(13)
            case 116: out.append(9)
            case 117:
                guard pos + 4 <= units.count else { throw fail("short unicode escape") }
                var n: UInt16 = 0
                for x in units[pos..<(pos + 4)] {
                    let d: UInt16
                    if x >= 48 && x <= 57 { d = x - 48 }
                    else if x >= 97 && x <= 102 { d = x - 87 }
                    else if x >= 65 && x <= 70 { d = x - 55 }
                    else { throw fail("bad unicode escape") }
                    n = n * 16 + d
                }
                out.append(n)
                pos += 4
            default: throw fail("bad escape")
            }
        }
        throw fail("unterminated string")
    }
}
