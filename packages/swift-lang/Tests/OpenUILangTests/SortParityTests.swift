// @Sort as react-lang runs it (QA 55, 56): V8's order for a list mixing numbers and text, and
// `localeCompare` in the user's locale.
import Foundation
@testable import OpenUILang
import XCTest

final class SortParityTests: XCTestCase {
    private func sorted(_ items: [PropValue], locale: Locale = Locale(identifier: "en_US")) -> [String] {
        (sortBuiltin(.array(items), .null, .null, locale: locale).arrayValue?.items ?? []).map { $0.jsString().string }
    }

    /// Formatted amounts next to numbers: react-lang (V8) gives 9, 10, 2,500.
    func testMixedNumbersAndTextSortAsV8() {
        XCTAssertEqual(sorted([.number(9), .number(10), .string("2,500")]), ["9", "10", "2,500"])
        XCTAssertEqual(sorted([.string("9"), .string("10"), .string("2,500")]), ["9", "10", "2,500"])
        XCTAssertEqual(sorted([.number(3), .number(1), .number(2)]), ["1", "2", "3"])
        XCTAssertEqual(sorted([.string("b"), .string("a"), .string("c")]), ["a", "b", "c"])
    }

    /// Text follows the locale, as `localeCompare`: in Swedish ä sorts after z.
    func testTextFollowsTheLocale() {
        let items: [PropValue] = [.string("z"), .string("ä")]
        XCTAssertEqual(sorted(items), ["ä", "z"])
        XCTAssertEqual(sorted(items, locale: Locale(identifier: "sv_SE")), ["z", "ä"])
    }
}
