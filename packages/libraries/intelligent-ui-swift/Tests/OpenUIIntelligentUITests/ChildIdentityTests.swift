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

    /// thesys #128: a row kept from the last update drew nothing where its component cell was.
    func testATableKeepsAComponentCellWhenARowIsAdded() throws {
        let first = #"root = Table(["Fruit", "Count", "Status"], [["Apples", 3, Badge("In stock", "success")]])"#
        let second = #"root = Table(["Fruit", "Count", "Status"], [["Apples", 3, Badge("In stock", "success")], ["Pears", 12, Badge("Lowish", "warning")]])"#
        let drawn = try texts(first, then: second)
        XCTAssert(drawn.contains("In stock"), "\(drawn)")
        XCTAssert(drawn.contains("Lowish"), "\(drawn)")
        // The rows swapped, then one removed.
        let swapped = #"root = Table(["Fruit", "Count", "Status"], [["Pears", 12, Badge("Lowish", "warning")], ["Apples", 3, Badge("In stock", "success")]])"#
        let afterSwap = try texts(second, then: swapped)
        XCTAssert(afterSwap.contains("In stock") && afterSwap.contains("Lowish"), "\(afterSwap)")
        let afterRemoval = try texts(second, then: first)
        XCTAssert(afterRemoval.contains("In stock") && !afterRemoval.contains("Lowish"), "\(afterRemoval)")
    }

    /// thesys #129: Swift Charts kept a tick's label box, so a longer label there was cut ("Febr…").
    func testAChartDrawsItsAxisLabelsInFullWhenRowsAreReordered() throws {
        let chart = { (rows: String) in "root = Chart(\"bar\", [\(rows)])" }
        let january = #"{month: "January", sales: 30}"#, february = #"{month: "February", sales: 45}"#, march = #"{month: "March", sales: 38}"#
        let drawn = try texts(chart([january, february, march].joined(separator: ", ")),
                              then: chart([january, march, february].joined(separator: ", ")))
        XCTAssert(drawn.contains { $0.contains("February") }, "\(drawn)")
    }
}
#endif