import Foundation

// Native only: UTF-16 text (brief "Safety design" 9).

/// Text as JavaScript sees it: UTF-16 code units, unpaired surrogates included. Lengths, indexes and
/// string comparisons in the language use code units. Convert to `String` only for display.
public struct LangText: Hashable, Sendable, ExpressibleByStringLiteral, CustomStringConvertible {
    /// The UTF-16 code units.
    public let utf16: [UInt16]
    public init(_ string: String) { utf16 = Array(string.utf16) }
    public init(utf16: [UInt16]) { self.utf16 = utf16 }
    public init(stringLiteral value: String) { utf16 = Array(value.utf16) }
    /// The text as a Swift string (an unpaired surrogate becomes U+FFFD).
    public var string: String {
        // Foundation's non-generic conversion: fast in unoptimized builds too (large JSON results).
        utf16.count < 64 ? String(decoding: utf16, as: UTF16.self)
            : utf16.withUnsafeBufferPointer { String(decoding: $0, as: UTF16.self) }
    }
    public var description: String { string }
    var isEmpty: Bool { utf16.isEmpty }
    static let empty = LangText(utf16: [])
}

// Character classes used by the lexer and preprocessing (ASCII, as lang-core's checks are).
@inline(__always) func isAlphaUnit(_ c: UInt16) -> Bool { (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c == 95 }
@inline(__always) func isDigitUnit(_ c: UInt16) -> Bool { c >= 48 && c <= 57 }
@inline(__always) func isWordUnit(_ c: UInt16) -> Bool { isAlphaUnit(c) || isDigitUnit(c) }

/// JavaScript's `\s` / `String.prototype.trim` whitespace set.
func isJSWhitespace(_ c: UInt16) -> Bool {
    switch c {
    case 9, 10, 11, 12, 13, 32, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF: return true
    default: return c >= 0x2000 && c <= 0x200A
    }
}

/// `String.prototype.trim`.
func trimJS(_ a: ArraySlice<UInt16>) -> ArraySlice<UInt16> {
    var lo = a.startIndex, hi = a.endIndex
    while lo < hi && isJSWhitespace(a[lo]) { lo += 1 }
    while hi > lo && isJSWhitespace(a[hi - 1]) { hi -= 1 }
    return a[lo..<hi]
}

/// `String.prototype.trimEnd`.
func trimEndJS(_ a: ArraySlice<UInt16>) -> ArraySlice<UInt16> {
    var hi = a.endIndex
    while hi > a.startIndex && isJSWhitespace(a[hi - 1]) { hi -= 1 }
    return a[a.startIndex..<hi]
}

func stringOf<C: Collection>(_ units: C) -> String where C.Element == UInt16 { String(decoding: units, as: UTF16.self) }
