// A chart's numeric axis (round ends, 1-2-5 ticks, short numbers), its category labels, and the
// tooltip: what it says, where it goes beside the pointer, and that it follows the pointer.
#if os(macOS)
import AppKit
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class ChartAxisAndTooltipTests: XCTestCase {
    func testADomainWidensToRoundEnds() {
        XCTAssertEqual([ChartScale.nice(0, 61).low, ChartScale.nice(0, 61).high], [0, 65])
        XCTAssertEqual([ChartScale.nice(-430_000, 2_890_000).low, ChartScale.nice(-430_000, 2_890_000).high], [-500_000, 3_000_000])
        XCTAssertEqual([ChartScale.nice(0.12, 0.31).low, ChartScale.nice(0.12, 0.31).high], [0.12, 0.32])
        XCTAssertEqual([ChartScale.nice(5, 5).low, ChartScale.nice(5, 5).high], [5, 5])
    }

    func testTicksAreOneTwoOrFiveStepsApart() {
        XCTAssertEqual(ChartScale.ticks(0, 65, count: 6), [0, 10, 20, 30, 40, 50, 60])
        XCTAssertEqual(ChartScale.ticks(0, 27, count: 6), [0, 5, 10, 15, 20, 25])
        XCTAssertEqual(ChartScale.ticks(-500_000, 3_000_000, count: 7), [-500_000, 0, 500_000, 1_000_000, 1_500_000, 2_000_000, 2_500_000, 3_000_000])
        // Steps below one are written without rounding error.
        XCTAssertEqual(ChartScale.ticks(0, 0.35, count: 7), [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35])
        XCTAssertEqual(ChartScale.ticks(3, 3, count: 5), [3])
        XCTAssertEqual(ChartScale.ticks(.nan, 3, count: 5), [])
        XCTAssertEqual(ChartScale.ticks(5, 1, count: 5), [])
    }

    func testAxisAndTooltipNumbers() {
        XCTAssertEqual([0, 500, 1500, 20_000, 2_500_000, 3e9, 4e12, -500_000, 0.25, 0.5, 4.1].map(ChartNumber.axis),
                       ["0", "500", "1.5K", "20K", "2.5M", "3.0B", "4.0T", "-500K", "0.25", "0.5", "4.1"])
        let us = Locale(identifier: "en_US")
        XCTAssertEqual([1593, 99_999, 123_456, 1_250_000, -430_000, 0.25].map { ChartNumber.tooltip($0, locale: us) },
                       ["1,593", "99,999", "123.4K", "1.2M", "-430K", "0.25"])
        XCTAssertEqual(ChartNumber.tooltip(1593, locale: Locale(identifier: "de_DE")), "1.593")
    }

    /// Right of the pointer with its top at the pointer; left when the right has no room; never
    /// past an edge.
    func testTheTooltipSitsBesideThePointerAndStaysInside() {
        let chart = CGSize(width: 560, height: 300), card = CGSize(width: 128, height: 90)
        XCTAssertEqual(ChartTooltipPlacement(pointer: CGPoint(x: 100, y: 50)).origin(of: card, in: chart), CGPoint(x: 120, y: 50))
        XCTAssertEqual(ChartTooltipPlacement(pointer: CGPoint(x: 500, y: 50)).origin(of: card, in: chart), CGPoint(x: 352, y: 50))
        XCTAssertEqual(ChartTooltipPlacement(pointer: CGPoint(x: 100, y: 290)).origin(of: card, in: chart), CGPoint(x: 120, y: 202))
        XCTAssertEqual(ChartTooltipPlacement(pointer: CGPoint(x: 100, y: 0)).origin(of: card, in: chart), CGPoint(x: 120, y: 8))
        // A chart too narrow for either side keeps the card inside.
        XCTAssertEqual(ChartTooltipPlacement(pointer: CGPoint(x: 80, y: 50)).origin(of: card, in: CGSize(width: 160, height: 300)).x, 8)
        let placement = ChartTooltipPlacement(pointer: .zero)
        XCTAssertEqual([40, 180, 400].map { placement.width(fitting: $0, in: 560) }, [128, 180, 240])
        XCTAssertEqual(placement.width(fitting: 180, in: 100), 84)
    }

    static let bars = """
        root = Col([Title("Sales and cost by month", "md"), Chart("bar", rows, "month", ["sales", "cost"])])
        rows = [{month: "Jan", sales: 30, cost: 22}, {month: "Feb", sales: 45, cost: 30}, {month: "Mar", sales: 38, cost: 28}, {month: "Apr", sales: 52, cost: 35}, {month: "May", sales: 61, cost: 40}]
        """

    /// The tooltip is a card beside the pointer, and moves with it.
    func testTheTooltipFollowsThePointer() throws {
        let drawn = Drawn(Self.bars, width: 592, height: 440)
        drawn.settle()
        drawn.unhover()
        XCTAssertFalse(try drawn.visibleText().contains("38"))
        let chart = try XCTUnwrap(drawn.frames("Chart").first)
        // Over March, the middle category.
        let x = chart.midX + 10
        drawn.hover(x, chart.minY + 60)
        let high = try drawn.textBox("38")
        XCTAssertTrue(try drawn.visibleText().contains("28"), "the second series")
        XCTAssertGreaterThan(high.minX, x + 20, "right of the pointer")
        XCTAssertLessThan(high.minX, x + 70)
        XCTAssertGreaterThan(high.minY, chart.minY + 60, "below the pointer's height")
        drawn.hover(x, chart.minY + 120)
        let low = try drawn.textBox("38")
        XCTAssertEqual(low.minY - high.minY, 60, accuracy: 3)
        XCTAssertEqual(low.minX, high.minX, accuracy: 3)
        // Near the right edge the card is on the pointer's left.
        drawn.hover(chart.maxX - 30, chart.minY + 60)
        XCTAssertLessThan(try drawn.textBox("61").maxX, chart.maxX - 30)
    }

    /// Every category's label is drawn, centred under its marks: the first and last of a line
    /// chart sit near the plot's edges and are not dropped.
    func testALineChartLabelsItsFirstAndLastCategory() throws {
        let drawn = Drawn("""
            root = Chart("line", rows, "day", ["high"])
            rows = [{day: "Mon", high: 21}, {day: "Tue", high: 23}, {day: "Wed", high: 19}, {day: "Thu", high: 25}, {day: "Fri", high: 27}, {day: "Sat", high: 24}]
            """, width: 592, height: 400)
        drawn.settle()
        let text = try drawn.visibleText()
        for day in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] { XCTAssertTrue(text.contains(day), "\(day) in \(text)") }
        let chart = try XCTUnwrap(drawn.frames("Chart").first)
        XCTAssertLessThan(try drawn.textBox("Sat").maxX, chart.maxX)
        XCTAssertGreaterThan(try drawn.textBox("Sat").midX, chart.maxX - 80)
    }

    /// The top tick's label is whole: there is page above its ink, inside the chart.
    func testTheTopTickLabelIsNotCut() throws {
        let drawn = Drawn(Self.bars, width: 592, height: 440)
        drawn.settle()
        let chart = try XCTUnwrap(drawn.frames("Chart").first)
        let top = try drawn.textBox("60")
        XCTAssertGreaterThan(top.minY, chart.minY + 1)
        XCTAssertFalse(try drawn.hasInk(CGRect(x: chart.minX, y: chart.minY, width: 30, height: 1)))
    }

    /// A scatter plot has as many ticks as its size has room for: the y labels stand clear of
    /// each other and the last x label ends inside the chart.
    /// A category label wraps between words; a word wider than its box stays on one line.
    func testACategoryLabelNeverBreaksInsideAWord() {
        XCTAssert(CategoryLabel.wordsFit("North America", in: 66))
        XCTAssertFalse(CategoryLabel.wordsFit("Telecommunications", in: 66))
        XCTAssertFalse(CategoryLabel.wordsFit("Entertainment and leisure", in: 66), "one long word is enough")
        XCTAssert(CategoryLabel.wordsFit("", in: 24))
    }

    func testAScatterPlotsTickLabelsDoNotCrowd() throws {
        let drawn = Drawn("""
        root = Chart("scatter", rows, "distance", ["rating"])
        rows = [{distance: 0.3, rating: 4.1}, {distance: 1.2, rating: 4.4}, {distance: 2.1, rating: 4.7}, \
        {distance: 4.6, rating: 4.8}, {distance: 5.2, rating: 4.5}]
        """, width: 420, height: 440)
        drawn.settle()
        let chart = try XCTUnwrap(drawn.frames("Chart").first)
        let text = try drawn.visibleText()
        XCTAssertFalse(text.contains("4.15"), "\(text)")
        XCTAssertLessThan(try drawn.textBox("4.2").maxY + 4, try drawn.textBox("4.1").minY)
        let last = try XCTUnwrap(["5.5", "6"].compactMap { try? drawn.textBox($0) }.first, "\(text)")
        XCTAssertLessThanOrEqual(last.maxX, chart.maxX)
    }
}
#endif
