// A container skips the children an update did not touch (FlexChild in LayoutPanel.swift). A
// child's position in the flattened list does not say it is the same component: when a nested
// list grows or shrinks, another node of the same type takes the position. These draw such an
// update and read the window: every position shows the new program's text.
#if os(macOS)
import XCTest
@testable import OpenUI
@testable import OpenUIIntelligentUI

@MainActor
final class ChildIdentityTests: XCTestCase {
    func texts(_ first: String, then second: String) throws -> [String] {
        let drawn = Drawn(first, height: 300)
        drawn.settle()
        drawn.update(second)
        drawn.settle()
        return try drawn.visibleText()
    }

    func testAListFromEachThatGrowsKeepsTheSiblingAfterIt() throws {
        let program = { (items: String) in "items = [\(items)]\nroot = Col([@Each(items, \"i\", Text(i)), Text(\"zulu last\")])" }
        XCTAssertEqual(try texts(program(#""alpha one", "bravo two""#), then: program(#""alpha one", "bravo two", "charlie three""#)),
                       ["alpha one", "bravo two", "charlie three", "zulu last"])
    }

    func testAnItemMovingBetweenNestedListsDrawsTheNewItems() throws {
        for container in ["Col", "Grid"] {
            XCTAssertEqual(try texts(#"root = \#(container)([[Text("alpha one"), Text("bravo two")], [Text("charlie three")]])"#,
                                     then: #"root = \#(container)([[Text("alpha one")], [Text("DELTA four"), Text("charlie three")]])"#).sorted(),
                           ["DELTA four", "alpha one", "charlie three"], container)  // sorted: a Grid's cells are read in no fixed order
        }
    }
}
#endif
