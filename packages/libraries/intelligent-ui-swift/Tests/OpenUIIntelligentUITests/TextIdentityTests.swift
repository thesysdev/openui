// Drawn text keeps its view when its words change, so a content transition (a widget's
// numeric text) can animate the change. Only a respelling that String equality calls
// unchanged makes a new view.
import XCTest
@testable import OpenUIIntelligentUI

final class TextIdentityTests: XCTestCase {
    func testChangedPrecomposedWordsKeepTheirIdentity() {
        XCTAssertNil(ExactText(respelling: "1"))
        XCTAssertNil(ExactText(respelling: "2"))
        XCTAssertNil(ExactText(respelling: "caf\u{e9} 12"))
    }

    func testAnEquivalentRespellingChangesIdentity() {
        let composed = "caf\u{e9}", decomposed = "cafe\u{301}"
        XCTAssertEqual(composed, decomposed)
        XCTAssertNotEqual(ExactText(respelling: composed), ExactText(respelling: decomposed))
        XCTAssertNotEqual(ExactText(respelling: decomposed), ExactText(respelling: "e\u{301}cafe\u{301}"))
        XCTAssertEqual(ExactText(respelling: decomposed), ExactText(respelling: "cafe\u{301}"))
    }
}
