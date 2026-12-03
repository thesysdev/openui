// What upstream's lib/Table draws, before any view (openui-rs's TableData):
// its columns, one cell per column in each row, and which columns align right.
import OpenUI

struct TableData {
    enum Cell {
        /// Text through upstream's `inline()` Markdown, or a formatted number.
        case text(String)
        /// A component, drawn as itself.
        case element(OpenUIValue)
    }

    let columns: [String]
    /// At most one cell per column, in column order. A short row's missing
    /// cells draw empty.
    let rows: [[Cell]]
    let rightAligned: [Bool]

    init(columns: [String], rows: [[OpenUIValue]]) {
        self.columns = columns
        let count = columns.count
        var counted = [Bool](repeating: false, count: count)
        var left = [Bool](repeating: false, count: count)
        self.rows = rows.map { values in
            values.prefix(count).enumerated().map { column, value in
                switch Self.alignment(of: value) {
                case .ignored: break
                case .number: counted[column] = true
                case .other: left[column] = true
                }
                return Self.cell(value)
            }
        }
        rightAligned = zip(counted, left).map { $0 && !$1 }
    }

    /// What one value draws as.
    static func cell(_ value: OpenUIValue) -> Cell {
        switch value.kind {
        case .element: .element(value)
        case let .number(number): .text(numberText(number))
        default: .text(text(value))
        }
    }

    /// `String(value ?? "")`.
    static func text(_ value: OpenUIValue) -> String {
        if value.isNull { return "" }
        return (try? OIUFn.string(OIUFn.text(value))) ?? "[object Object]"
    }

    /// `value.toLocaleString("en-US", {maximumFractionDigits: 2})`.
    static func numberText(_ value: Double) -> String {
        if value.isNaN { return "NaN" }
        if value.isInfinite { return value < 0 ? "-∞" : "∞" }
        return OIUFn.localeNumber(value)
    }

    enum Alignment { case ignored, number, other }

    /// A column aligns right, header too, when every cell that is not empty
    /// is a number or an amount. Missing, null and "" cells, and "n/a", "—",
    /// "–" and "-" (trimmed, any case), are ignored. A column of only
    /// ignored cells aligns left.
    static func alignment(of cell: OpenUIValue) -> Alignment {
        switch cell.kind {
        case .null: return .ignored
        case .number: return .number
        case .string:
            let trimmed = Array(OIUFn.trim(OIUFn.units(cell) ?? []))
            if trimmed.isEmpty || isEmptyMarker(trimmed) { return .ignored }
            return isAmount(trimmed) ? .number : .other
        default: return .other
        }
    }

    /// `/^(n\/a|—|–|-)$/i`.
    static func isEmptyMarker(_ units: [UInt16]) -> Bool {
        switch units.map({ (65...90).contains($0) ? $0 + 32 : $0 }) {
        case [0x6E, 0x2F, 0x61], [0x2014], [0x2013], [0x2D]: true
        default: false
        }
    }

    /// Upstream's NUMERIC, `/^[-+−]?[$€£¥₹]?\s?\d[\d,]*(\.\d+)?\s?(%|[kKmMbB]|bn)?$/`,
    /// on UTF-16 units: `\d` is ASCII and `\s` is JavaScript's whitespace.
    /// No part can match what the next part starts with, so one greedy pass
    /// decides it.
    static func isAmount(_ units: [UInt16]) -> Bool {
        var rest = units[...]
        func take(_ matches: (UInt16) -> Bool) -> Bool {
            guard let unit = rest.first, matches(unit) else { return false }
            rest.removeFirst()
            return true
        }
        func digit(_ unit: UInt16) -> Bool { (0x30...0x39).contains(unit) }
        _ = take { $0 == 0x2D || $0 == 0x2B || $0 == 0x2212 }
        _ = take { [0x24, 0x20AC, 0xA3, 0xA5, 0x20B9].contains($0) }
        _ = take(JSWhitespace.isWhitespace)
        guard take(digit) else { return false }
        while take({ digit($0) || $0 == 0x2C }) {}
        if rest.first == 0x2E, rest.dropFirst().first.map(digit) == true {
            rest.removeFirst()
            while take(digit) {}
        }
        _ = take(JSWhitespace.isWhitespace)
        switch Array(rest) {
        case [], [0x25], [0x6B], [0x4B], [0x6D], [0x4D], [0x62], [0x42], [0x62, 0x6E]: return true
        default: return false
        }
    }
}
