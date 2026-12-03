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
        let row = try XCTUnwrap(value(#"["a **b**", 1234.5678, null, true, ["x", 1], {"k": 1}]"#).arrayValue)
        let texts = row.map { value -> String? in
            if case let .text(text) = TableData.cell(value) { return text }
            return nil
        }
        XCTAssertEqual(texts, ["a **b**", "1,234.57", "", "true", "x,1", "[object Object]"])
    }

    func testARowDrawsOneCellPerColumn() throws {
        let rows = try [value(#"["a", "b", "c"]"#), value(#"["only"]"#)].map { try XCTUnwrap($0.arrayValue) }
        let model = TableStore().update(columns: ["One", "Two"], rows: rows, theme: .light)
        XCTAssertEqual(model.rows.map(\.cells.count), [2, 2])
        guard case .empty = model.rows[1].cells[1] else { return XCTFail("a short row's missing cell draws empty") }
    }

    func testNumberAndAmountColumnsAlignRight() throws {
        let rows = try [
            value(#"[1, "$1.2k", "n/a", "x", "12 %", "-"]"#),
            value(#"[2, "€3,000", "—", "4", "−5bn", ""]"#),
        ].map { try XCTUnwrap($0.arrayValue) }
        let model = TableStore().update(columns: ["a", "b", "c", "d", "e", "f"], rows: rows, theme: .light)
        XCTAssertEqual(model.rightAligned, [true, true, false, false, true, false])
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
final class TableStoreTests: XCTestCase {
    private func rows(_ json: String) throws -> [[OpenUIValue]] {
        try XCTUnwrap(OpenUIValue(json: json).arrayValue).map { try XCTUnwrap($0.arrayValue) }
    }

    func testAnAppendedRowLeavesEarlierRowsParsed() throws {
        let store = TableStore()
        let first = store.update(columns: ["A", "B"], rows: try rows(#"[["a", 1], ["b", 2]]"#), theme: .light)
        let second = store.update(columns: ["A", "B"], rows: try rows(#"[["a", 1], ["b", 2], ["c", 3]]"#), theme: .light)
        XCTAssertEqual(second.rows.count, 3)
        XCTAssertEqual(first.rows[0], second.rows[0])
        XCTAssertEqual(first.rows[1], second.rows[1])
        XCTAssertEqual(second.rightAligned, [false, true])
    }

    func testAChangedRowIsParsedAgainAndItsVotesAndWidthsRecounted() throws {
        let store = TableStore()
        let long = String(repeating: "wide ", count: 20)
        let wide = store.update(columns: ["A", "B"], rows: try rows(#"[["a", 1], ["\#(long)", "x"]]"#), theme: .light)
        XCTAssertEqual(wide.rightAligned, [false, false])
        let narrow = store.update(columns: ["A", "B"], rows: try rows(#"[["a", 1], ["b", 2]]"#), theme: .light)
        XCTAssertEqual(wide.rows[0], narrow.rows[0])
        XCTAssertNotEqual(wide.rows[1], narrow.rows[1])
        XCTAssertEqual(narrow.rightAligned, [false, true])
        XCTAssertLessThan(narrow.textWidths[0], wide.textWidths[0] / 4)
    }

    func testCellWidthsComeFromTheirText() throws {
        let style = WordStyle(metrics: MarkdownTable.body, color: IntelligentTheme.light.ink)
        let short = TableText.markdown("ab", style: style, theme: .light)
        let long = TableText.markdown("ab ab ab ab", style: style, theme: .light)
        let marked = TableText.markdown("**ab ab ab ab**", style: style, theme: .light)
        XCTAssertGreaterThan(short.width, 0)
        XCTAssertGreaterThan(long.width, 3 * short.width)
        XCTAssertGreaterThan(marked.width, long.width, "strong text is wider")
        XCTAssertEqual(TableText.markdown("  ab   ab ", style: style, theme: .light).width,
                       TableText.markdown("ab ab", style: style, theme: .light).width, "whitespace collapses")
        XCTAssertEqual(long.lines(at: long.width), 1)
        XCTAssertGreaterThan(long.lines(at: short.width * 2), 1)
    }

    func testMarkdownTableRowsAreAsTallAsTheirWrappedCells() {
        let store = MarkdownTableStore()
        let words = String(repeating: "several words ", count: 8)
        _ = store.update(head: ["Key", "Value"], rows: [["a", "short"], ["b", words]], theme: .light)
        let style = TableStyle(compact: false)
        let narrow = store.heights(widths: [60, 80], style: style)
        XCTAssertEqual(narrow.offset(1), 21 + 26 + 1, "one line, its padding and the rule")
        XCTAssertGreaterThan(narrow.offset(2) - narrow.offset(1), 3 * 21 + 26)
        let wide = store.heights(widths: [60, 2000], style: style)
        XCTAssertEqual(wide.offset(2), 2 * 48)
    }

    func testTheRowWindowCoversTheVisibleRowsInWholeBlocks() {
        let heights = TableRowHeights(count: 2000, uniform: 48)
        XCTAssertEqual(heights.total, 2000 * 48 - 1)
        XCTAssertEqual(heights.index(at: 48 * 100 + 1), 100)
        let window = TableRowWindow.around(CGRect(x: 0, y: 48 * 100, width: 300, height: 900), heights: heights)
        XCTAssertLessThanOrEqual(window.start, 100)
        XCTAssertGreaterThanOrEqual(window.end, 100 + 900 / 48)
        XCTAssertEqual(window.start % TableRowWindow.block, 0)
        XCTAssertLessThan(window.end - window.start, 4 * TableRowWindow.block)
        // A table below the screen keeps a small window, and one with no scroll view draws every row.
        XCTAssertEqual(TableRowWindow.around(CGRect(x: 0, y: -2000, width: 300, height: 900), heights: heights).start, 0)
        XCTAssertEqual(TableRowWindow.around(nil, heights: heights), .all)
        let measured = TableRowHeights(count: 4, uniform: 48, measured: [1: 100])
        XCTAssertEqual(measured.offset(2), 148)
        XCTAssertEqual(measured.index(at: 120), 1)
        XCTAssertEqual(measured.index(at: 148), 2)
    }
}

private extension NSView {
    func subviews<T: NSView>(of type: T.Type) -> [T] {
        var found: [T] = []
        var pending = [self]
        while let view = pending.popLast() {
            if let match = view as? T { found.append(match) }
            pending.append(contentsOf: view.subviews.reversed())
        }
        return found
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

    /// The text views in the stream's window whose text starts with `prefix`.
    private func texts(_ prefix: String, in view: NSView) -> [String] {
        var found: [String] = []
        var pending = [view]
        while let view = pending.popLast() {
            if let value = view.accessibilityValue() as? String, value.hasPrefix(prefix) { found.append(value) }
            pending.append(contentsOf: view.subviews)
        }
        return found
    }

    func testALongTableInAScrollViewDrawsOnlyTheRowsOnScreen() throws {
        let stream = PerformanceTests.Stream()
        defer { stream.close() }
        _ = stream.chunk(PerformanceTests.table(2000), streaming: false)
        let shown = texts("Row ", in: stream.host)
        XCTAssert(shown.contains("Row 0"), "\(shown.prefix(5))")
        XCTAssertLessThan(shown.count, 100, "rows drawn of 2000")
        let scroll = try XCTUnwrap(stream.host.subviews(of: NSScrollView.self).first)
        let document = try XCTUnwrap(scroll.documentView)
        XCTAssertGreaterThan(document.frame.height, 2000 * 40, "the rows not drawn keep their height")
        // Scrolled far down, the rows in view are drawn.
        scroll.contentView.scroll(to: NSPoint(x: 0, y: 60_000))
        scroll.reflectScrolledClipView(scroll.contentView)
        for _ in 0..<5 { stream.pump(); RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        let end = texts("Row ", in: stream.host)
        let numbers = end.compactMap { Int($0.dropFirst(4)) }
        let middle = Int(scroll.documentVisibleRect.midY / 48)
        XCTAssert(numbers.contains { abs($0 - middle) <= 3 }, "\(numbers.min() ?? -1)...\(numbers.max() ?? -1) near \(middle)")
        XCTAssertLessThan(end.count, 100)
        XCTAssertFalse(end.contains("Row 0"))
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
