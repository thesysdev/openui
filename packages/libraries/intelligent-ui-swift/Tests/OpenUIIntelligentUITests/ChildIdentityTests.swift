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

    /// How many pixels differ between `second` drawn after `first` in one view and `second` drawn fresh.
    func pixelsDifferentFromFresh(_ first: String, then second: String, width: CGFloat = 480, height: CGFloat = 300) throws -> Int {
        let edited = Drawn(first, width: width, height: height)
        edited.settle()
        edited.update(second)
        edited.settle()
        let fresh = Drawn(second, width: width, height: height)
        fresh.settle()
        let a = try edited.bitmap(), b = try fresh.bitmap()
        XCTAssertEqual(a.bytesPerRow * a.pixelsHigh, b.bytesPerRow * b.pixelsHigh)
        let count = min(a.bytesPerRow * a.pixelsHigh, b.bytesPerRow * b.pixelsHigh), step = a.bitsPerPixel / 8
        let left = try XCTUnwrap(a.bitmapData), right = try XCTUnwrap(b.bitmapData)
        return stride(from: 0, to: count - step + 1, by: step).count { offset in
            (0..<step).contains { abs(Int(left[offset + $0]) - Int(right[offset + $0])) > 8 }
        }
    }

    /// thesys #131: a column kept the width of a component that had moved to another column.
    func testATableIsAsWideAsAFreshOneAfterAComponentCellMoves() throws {
        let table = { (last: String) in
            #"root = Col([Table(["Fruit", "Qty", "Price", "Status"], [["Apples", 3, 1.2, Badge("In stock", "success")], ["Pears", 12, 0.85, Badge("Low", "warning")], ["Cherries", 140, 4.5, Badge("Sold out", "danger")], \#(last)])])"#
        }
        let componentFirst = table(#"[Text("Ask at the counter", "sm", "muted"), 3, 0, "Figs"]"#)
        let componentLast = table(#"["Figs", 0, 3, Text("Ask at the counter", "sm", "muted")]"#)
        XCTAssertEqual(try pixelsDifferentFromFresh(componentFirst, then: componentLast), 0)
        XCTAssertEqual(try pixelsDifferentFromFresh(componentLast, then: componentFirst), 0)
        // A component that gives way to a narrower one in the same cell.
        let narrow = table(#"[Text("Ask", "sm", "muted"), 3, 0, "Figs"]"#)
        XCTAssertEqual(try pixelsDifferentFromFresh(componentFirst, then: narrow), 0)
    }

    /// thesys #129: Swift Charts kept a tick's label box, so a longer label there was cut ("Febr…").
    func testAChartDrawsItsAxisLabelsInFullWhenRowsAreReordered() throws {
        let chart = { (rows: String) in "root = Chart(\"bar\", [\(rows)])" }
        let january = #"{month: "January", sales: 30}"#, february = #"{month: "February", sales: 45}"#, march = #"{month: "March", sales: 38}"#
        let drawn = try texts(chart([january, february, march].joined(separator: ", ")),
                              then: chart([january, march, february].joined(separator: ", ")))
        XCTAssert(drawn.contains { $0.contains("February") }, "\(drawn)")
    }

    /// thesys #129: after rows are swapped, removed or moved, the x-axis labels sit where a fresh chart draws them.
    func testAChartsAxisLabelsMatchAFreshChartAfterItsRowsChange() throws {
        let bars = { (rows: [String]) in
            "root = Col([Title(\"Sales and cost by month\", \"md\"), Chart(\"bar\", rows, \"month\", [\"sales\", \"cost\"])])\nrows = [\(rows.joined(separator: ", "))]"
        }
        let months = [#"{month: "Jan", sales: 30, cost: 22}"#, #"{month: "Feb", sales: 45, cost: 30}"#, #"{month: "Mar", sales: 38, cost: 28}"#,
                      #"{month: "Apr", sales: 52, cost: 35}"#, #"{month: "May", sales: 61, cost: 40}"#]
        let swapped = [months[0], months[2], months[1], months[3], months[4]]
        let removed = [months[0], months[2], months[3], months[4]]
        for (name, first, second) in [("swap", months, swapped), ("swap back", swapped, months), ("remove", months, removed), ("add", removed, months)] {
            XCTAssertEqual(try pixelsDifferentFromFresh(bars(first), then: bars(second), height: 400), 0, name)
        }
        let lines = { (rows: [String]) in
            "root = Col([Title(\"Temperature this week\", \"md\"), Chart(\"line\", rows, \"day\", [\"high\", \"low\"])])\nrows = [\(rows.joined(separator: ", "))]"
        }
        let days = [#"{day: "Mon", high: 21, low: 12}"#, #"{day: "Tue", high: 23, low: 13}"#, #"{day: "Wed", high: 19, low: 11}"#,
                    #"{day: "Thu", high: 25, low: 15}"#, #"{day: "Fri", high: 27, low: 16}"#, #"{day: "Sat", high: 24, low: 14}"#]
        let moved = [days[5]] + days.prefix(5)
        XCTAssertEqual(try pixelsDifferentFromFresh(lines(days), then: lines(moved), height: 400), 0, "last first")
        XCTAssertEqual(try pixelsDifferentFromFresh(lines(moved), then: lines(days), height: 400), 0, "first last")
    }
}
#endif
