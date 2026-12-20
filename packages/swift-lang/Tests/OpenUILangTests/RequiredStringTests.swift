import OpenUILang
import XCTest

final class RequiredStringTests: XCTestCase {
    func testRequiredUsesECMAScriptWhitespace() {
        let rules = [ParsedRule(type: "required")]
        XCTAssertEqual(validate(.string(" \t\n\u{00A0}\u{FEFF}"), rules), "This field is required")
        XCTAssertNil(validate(.string(" Ada "), rules))
        XCTAssertNil(validate(.string("  "), [ParsedRule(type: "minLength", arg: .number(2))]))
    }
}
