// Table drawn from OpenUI Lang programs, and the rules behind it. Ported from
// openui-rs's TableDataTests, TableGeometryTests and TableDrawingTests.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class TableDataTests: XCTestCase {
    private func value(_ json: String) throws -> OpenUIValue { try OpenUIValue(json: json) }

    func testCellsFollowUpstreamsTextAndNumberRules() throws {
        let rows = try [value(#"["a **b**", 1234.5678, null, true, ["x", 1], {"k": 1}]"#)].map { try XCTUnwrap($0.arrayValue) }
        let data = TableData(columns: ["A", "B", "C", "D", "E", "F"], rows: rows)
        let texts = data.rows[0].map { cell -> String? in
            if case let .text(text) = cell { return text }
            return nil
        }
        XCTAssertEqual(texts, ["a **b**", "1,234.57", "", "true", "x,1", "[object Object]"])
    }

    func testARowDrawsOneCellPerColumn() throws {
        let rows = try [value(#"["a", "b", "c"]"#), value(#"["only"]"#)].map { try XCTUnwrap($0.arrayValue) }
        let data = TableData(columns: ["One", "Two"], rows: rows)
        XCTAssertEqual(data.rows.map(\.count), [2, 1])
    }

    func testNumberAndAmountColumnsAlignRight() throws {
        let rows = try [
            value(#"[1, "$1.2k", "n/a", "x", "12 %", "-"]"#),
            value(#"[2, "€3,000", "—", "4", "−5bn", ""]"#),
        ].map { try XCTUnwrap($0.arrayValue) }
        let data = TableData(columns: ["a", "b", "c", "d", "e", "f"], rows: rows)
        XCTAssertEqual(data.rightAligned, [true, true, false, false, true, false])
    }

    func testUpstreamsAmountPattern() {
        for amount in ["1", "-1", "+1", "−1", "$1", "€ 1", "1,000.50", "45%", "3k", "2 M", "1bn", "₹10"] {
            XCTAssert(TableData.isAmount(Array(amount.utf16)), amount)
        }
        for other in ["", "$", "1.", "1.2.3", "a1", "1 k k", "1bnx", "١٢", "--1", "1e5"] {
            XCTAssertFalse(TableData.isAmount(Array(other.utf16)), other)
        }
    }

    func testTracksTakeAnEqualShareAndGrowToTheirWidestCell() {
        let tracks = TableTracks(minimums: [50, 200, 10], available: 300)
        XCTAssertEqual(tracks.widths, [100, 200, 100])
        XCTAssertEqual(tracks.width, 400)
        XCTAssertEqual(TableTracks(minimums: [30, 40], available: nil).widths, [30, 40])
    }
}

@MainActor
final class TableDrawingTests: XCTestCase {
    func testATableDrawsItsHeaderCellsAndComponents() throws {
        let drawn = Drawn(#"""
        root = Col([Table(["City", "Rating", "Badge"], [["Lisbon", 4.5, Badge("Hot")], ["Oslo", 3, "plain"], "dropped"])])
        """#, width: 390, height: 300)
        XCTAssertEqual(drawn.mounted["Table"], 1)
        XCTAssertEqual(drawn.mounted["Badge"], 1)
        let text = try drawn.visibleText().joined(separator: " ")
        for word in ["City", "Rating", "Lisbon", "4.5", "Oslo", "Hot", "plain"] {
            XCTAssert(text.contains(word), "\(word) in \(text)")
        }
        // Three equal tracks across the 390-point table; numbers align right.
        let table = try drawn.frame(0)
        XCTAssertEqual(table.width, 390)
        let rating = try drawn.textBox("Rating"), four = try drawn.textBox("4.5")
        // The number ends at its track's end less the 16-point inset.
        XCTAssertEqual(four.maxX, table.minX + 2 * 390 / 3 - 16, accuracy: 8)
        XCTAssertGreaterThan(rating.minX, table.minX + 130)
        let city = try drawn.textBox("City"), lisbon = try drawn.textBox("Lisbon")
        XCTAssertEqual(city.minX, lisbon.minX, accuracy: 3)
        // Header row on the surface fill, below it a 1-point rule.
        let header = try drawn.pixel(table.minX + 5, table.minY + 5)
        XCTAssert(header.isClose(to: try swatch(IntelligentTheme.light.surface, over: .white), within: 3), "\(header)")
    }

    func testAWideTableScrollsSideways() throws {
        let drawn = Drawn(#"""
        root = Col([Table(["A very long first heading", "A second long heading", "And a third heading"], [["1", "2", "3"]])])
        """#, width: 200, height: 200)
        let table = try drawn.frame(0)
        XCTAssertEqual(table.width, 200)
        let scroll = try XCTUnwrap(drawn.scrollViews().first)
        XCTAssertGreaterThan(scroll.documentView?.frame.width ?? 0, 400)
    }
}
#endif
