// A program draws through the public API with this library.
#if os(macOS)
import OpenUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class SmokeTests: XCTestCase {
    func testColDrawsItsChildren() throws {
        let drawn = Drawn(#"root = Col(["Hello", Divider(), "World"])"#)
        XCTAssertEqual(drawn.mounted["Col"], 1, "\(drawn.mounted)")
        XCTAssertEqual(drawn.mounted["Divider"], 1, "\(drawn.mounted)")
        XCTAssertEqual(try drawn.visibleText(), ["Hello", "World"])
    }
}
#endif
