// Text: formatting and string edits. Upstream's lib/functions/text.ts, in its order.
import Foundation
import OpenUI
import OpenUILang

// `string | number` (Pad's value, a date, a row key). Plain comments: a doc comment would become
// a description.
@OpenUIModel
enum OIUFnTextOrNumber {
    case text(String)
    case number(Double)
}

enum OIUFnFormatKind: String, OpenUIChoice {
    case number, currency, percent, compact
}

enum OIUFnDurationStyle: String, OpenUIChoice {
    case short, clock
}

/// Number as text: "number" 12,345.6, "currency" $12,345.68 (currency is a code like "EUR"), "percent" 45 -> 45%, "compact" 1.2M ($1.2M with a currency)
@OpenUIName("Format")
@OpenUIFunction
struct OIUFormat {
    var value: Double
    var kind: OIUFnFormatKind?
    var decimals: Double?
    var currency: String?
    nonisolated func callAsFunction() throws -> String {
        guard value.isFinite else { throw OIUFunctionError("value is not a finite number") }
        let compact = kind == .compact
        // decimals caps the digits; only currency pads to it, so 600 never reads "600.0".
        let usesCurrency = kind == .currency || (compact && currency?.isEmpty == false)
        let fallback = compact || kind == .percent ? 1 : 2
        let places = decimals.map { Int(Swift.min(10, Swift.max(0, $0))) } ?? fallback
        let amount = OIUFn.FormatAmount(value, places: places, padded: kind == .currency, compact: compact)
        let prefix = usesCurrency ? amount.currencyPrefix(currency ?? "USD") : ""
        return amount.sign + prefix + amount.text + (kind == .percent ? "%" : "")
    }
}

/// Joins the items (or their field) into text with sep (default ", "), skipping nulls
@OpenUIName("Join")
@OpenUIFunction
struct OIUJoin {
    var list: [OpenUIValue]
    var sep: String?
    var field: String?
    nonisolated func callAsFunction() throws -> String {
        let read = OIUFn.fieldReader(field ?? "", methods: true)
        let separator = Array((sep ?? ", ").utf16)
        var out: [UInt16] = []
        var first = true
        for item in list {
            guard let value = read(item), !value.isNull else { continue }
            if !first { out.append(contentsOf: separator) }
            first = false
            switch value.kind {
            case .array, .object, .element, .action, .binding: out.append(contentsOf: OIUFn.stringify(value))
            default: out.append(contentsOf: try OIUFn.text(value))
            }
        }
        return OIUFn.string(out)
    }
}

/// Count and word: @Plural(1, "guest") is "1 guest", 3 gives "3 guests"; plural defaults to word + "s"
@OpenUIName("Plural")
@OpenUIFunction
struct OIUPlural {
    var n: Double
    var word: String
    var plural: String?
    nonisolated func callAsFunction() -> String {
        OIUFn.localeNumber(n) + " " + (abs(n) == 1 ? word : (plural ?? word + "s"))
    }
}

/// Pads the start of value to length with char (default "0"), e.g. 7 -> "07"
@OpenUIName("Pad")
@OpenUIFunction
struct OIUPad {
    var value: OIUFnTextOrNumber
    var length: Double
    var char: String?
    nonisolated func callAsFunction() -> String {
        let text: [UInt16]
        switch value {
        case .text(let s): text = Array(s.utf16)
        case .number(let n): text = Array(OIUFn.numberText(n).utf16)
        }
        let width = Int(Swift.max(0, Swift.min(1000, length.rounded(.towardZero))))
        let missing = width - text.count
        guard missing > 0 else { return OIUFn.string(text) }
        let fill = Array((char?.isEmpty == false ? char! : "0").utf16)
        var prefix: [UInt16] = []
        while prefix.count < missing { prefix.append(contentsOf: fill.prefix(missing - prefix.count)) }
        return OIUFn.string(prefix + text)
    }
}

/// Text in upper case
@OpenUIName("Upper")
@OpenUIFunction
struct OIUUpper {
    var text: String
    nonisolated func callAsFunction() -> String { text.uppercased() }
}

/// Text in lower case
@OpenUIName("Lower")
@OpenUIFunction
struct OIULower {
    var text: String
    nonisolated func callAsFunction() -> String {
        // Unicode Final_Sigma: case-ignorable scalars are skipped on either side, and the lookahead
        // stops at the next significant scalar.
        var rest = text.unicodeScalars[...]
        var precededByCased = false
        var result = ""
        while let scalar = rest.popFirst() {
            if scalar == "Σ", precededByCased,
               rest.first(where: { !$0.properties.isCaseIgnorable })?.properties.isCased != true {
                result += "ς"
            } else {
                result += scalar.properties.lowercaseMapping
            }
            if !scalar.properties.isCaseIgnorable { precededByCased = scalar.properties.isCased }
        }
        return result
    }
}

/// Text without spaces at the start and end
@OpenUIName("Trim")
@OpenUIFunction
struct OIUTrim {
    var text: String
    nonisolated func callAsFunction() -> String { OIUFn.string(OIUFn.trim(Array(text.utf16))) }
}

/// Each word with a capital first letter, e.g. "new york" is "New York"
@OpenUIName("Capitalize")
@OpenUIFunction
struct OIUCapitalize {
    var text: String
    nonisolated func callAsFunction() -> String {
        // /(^|[\s\-(/"])(\p{L})/gu: a letter at the start or after a space, -, (, / or ".
        var result = ""
        var atStart = true
        for scalar in text.unicodeScalars {
            switch scalar.properties.generalCategory {
            case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter:
                result += atStart ? String(scalar).uppercased() : String(scalar)
            default:
                result.unicodeScalars.append(scalar)
            }
            atStart = scalar == "-" || scalar == "(" || scalar == "/" || scalar == "\""
                || UInt16(exactly: scalar.value).map(OIUFn.isWhitespace) == true
        }
        return result
    }
}

/// List of the parts of text between sep (default ","), each trimmed, empty parts dropped, e.g. @Split("a, b,,c") is ["a", "b", "c"]
@OpenUIName("Split")
@OpenUIFunction
struct OIUSplit {
    var text: String
    var sep: String?
    nonisolated func callAsFunction() throws -> [String] {
        let units = Array(text.utf16)
        let separator = Array((sep ?? ",").utf16)
        var out: [String] = []
        func append<C: Collection>(_ part: C) throws where C.Element == UInt16 {
            guard !part.isEmpty else { return }
            guard out.count < OIUFn.maxItems else { throw OIUFunctionError("more than \(OIUFn.maxItems) items") }
            out.append(OIUFn.string(part))
        }
        if separator.isEmpty {
            // split("") gives the code units; trimming drops the white space ones.
            for unit in units where !OIUFn.isWhitespace(unit) { try append([unit]) }
        } else {
            for part in OIUFn.split(units, by: separator) { try append(OIUFn.trim(part)) }
        }
        return out
    }
}

/// Text with every find replaced by replacement
@OpenUIName("Replace")
@OpenUIFunction
struct OIUReplace {
    var text: String
    var find: String
    var replacement: String
    nonisolated func callAsFunction() -> String {
        guard !find.isEmpty else { return text }
        let parts = OIUFn.split(Array(text.utf16), by: Array(find.utf16))
        return OIUFn.string(Array(parts.joined(separator: Array(replacement.utf16))))
    }
}

/// Seconds as text: "short" 1h 20m, 4m 05s, 45s (default); "clock" 1:20:00, 4:05
@OpenUIName("Duration")
@OpenUIFunction
struct OIUDuration {
    var seconds: Double
    var style: OIUFnDurationStyle?
    nonisolated func callAsFunction() throws -> String {
        guard seconds.isFinite else { throw OIUFunctionError("seconds is not a finite number") }
        let sign = seconds < 0 ? "-" : ""
        let total = OIUFn.round(abs(seconds))
        let h = (total / 3600).rounded(.down)
        let m = Int(total.truncatingRemainder(dividingBy: 3600) / 60)
        let s = Int(total.truncatingRemainder(dividingBy: 60))
        func two(_ n: Int) -> String { n < 10 ? "0" + String(n) : String(n) }
        if style == .clock {
            return sign + (h == 0 ? String(m) : OIUFn.numberText(h) + ":" + two(m)) + ":" + two(s)
        }
        if h != 0 { return sign + OIUFn.numberText(h) + "h" + (m == 0 ? "" : " \(m)m") }
        if m != 0 { return "\(sign)\(m)m" + (s == 0 ? "" : " \(two(s))s") }
        return "\(sign)\(s)s"
    }
}

/// value, or fallback when value is null, "" or not a number, e.g. an empty number input: @Default($weight, 0)
@OpenUIName("Default")
@OpenUIFunction
struct OIUDefault {
    var value: OpenUIValue?
    var fallback: OpenUIValue
    nonisolated func callAsFunction() -> OpenUIValue {
        guard let value, !value.isNull else { return fallback }
        switch value.kind {
        case .string(let text) where text.utf16.isEmpty: return fallback
        case .number(let n) where n.isNaN: return fallback
        default: return value
        }
    }
}

// MARK: Shared by the text functions

extension OIUFn {
    /// `text.split(separator)` for a non-empty literal separator, on code units.
    static func split(_ text: [UInt16], by separator: [UInt16]) -> [ArraySlice<UInt16>] {
        var parts: [ArraySlice<UInt16>] = []
        var start = 0
        var i = 0
        while i + separator.count <= text.count {
            if text[i..<(i + separator.count)].elementsEqual(separator) {
                parts.append(text[start..<i])
                i += separator.count
                start = i
            } else {
                i += 1
            }
        }
        parts.append(text[start...])
        return parts
    }
}
