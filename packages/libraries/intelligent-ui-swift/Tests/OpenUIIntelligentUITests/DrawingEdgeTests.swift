// Marks at the edge of a drawing: a pill's outline stays inside its capsule, a chart's top tick
// label is whole, and a scatter point on an axis' first or last value keeps its whole marker.
#if os(macOS)
import AppKit
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class DrawingEdgeTests: XCTestCase {
    /// The continuous capsule's inset outline drew a vertical bar at each end of a pill, outside
    /// the capsule. Two points from the pill's start, nine above its middle, is outside a
    /// 42-point capsule (its edge there is 2 points in) and must be the page.
    func testARadioPillDrawsNothingOutsideItsCapsule() throws {
        let drawn = Drawn(#"root = Col([RadioGroup($pace, ["Relaxed", "Packed"], "Pace", "pills")])"# + "\n$pace = \"Relaxed\"")
        let group = try XCTUnwrap(drawn.frames("RadioGroup").first)
        // The selected pill is the first tall dark run down a column inside it.
        let column = group.minX + 20
        let top = try XCTUnwrap(stride(from: group.minY, to: group.maxY, by: 1).first {
            // Dark here and 12 points lower: the pill, not a letter of the label above it.
            ((try? drawn.pixel(column, $0 + 0.5).r) ?? 255) < 40 && ((try? drawn.pixel(column, $0 + 12.5).r) ?? 255) < 40
        })
        let middle = top + 21
        XCTAssertTrue(try drawn.hasInk(CGRect(x: group.minX + 6, y: middle - 1, width: 4, height: 2)), "the pill")
        for y in [middle - 10, middle + 8] {
            XCTAssertFalse(try drawn.hasInk(CGRect(x: group.minX, y: y, width: 1.5, height: 2)), "a bar at the pill's start")
        }
    }

    func testAChartsTopTickLabelIsWhole() throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Chart-1", withExtension: "oui", subdirectory: "Fixtures/Examples"))
        let drawn = Drawn(try String(contentsOf: url, encoding: .utf8), width: 398, height: 420)
        let text = try drawn.visibleText()
        for label in ["75", "50", "25"] { XCTAssertTrue(text.contains(label), "\(label) in \(text)") }
    }

    /// The marker pixels in the plot (the legend's dot is below it).
    func markerPixels(_ rows: String) throws -> Int {
        let drawn = Drawn("root = Col([Chart(\"scatter\", rows, \"x\", [\"y\"])])\nrows = [\(rows)]", width: 398, height: 420)
        let chart = try XCTUnwrap(drawn.frames("Chart").first)
        let rep = try drawn.bitmap()
        let scale = CGFloat(rep.pixelsWide) / drawn.window.frame.width
        var count = 0
        for y in Int(chart.minY * scale)..<Int((chart.maxY - 26) * scale) {
            for x in Int(chart.minX * scale)..<min(rep.pixelsWide, Int(chart.maxX * scale)) {
                guard let colour = rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { continue }
                if colour.blueComponent > 0.8, colour.redComponent < 0.5 { count += 1 }
            }
        }
        return count
    }

    /// Two points on the plot's corners draw as much as two points inside it.
    func testAScatterPointOnTheFirstOrLastValueKeepsItsWholeMarker() throws {
        let corners = try markerPixels("{x: 1, y: 1}, {x: 4, y: 4}")
        let three = try markerPixels("{x: 1, y: 1}, {x: 2, y: 2}, {x: 4, y: 4}")
        let four = try markerPixels("{x: 1, y: 1}, {x: 2, y: 2}, {x: 3, y: 3}, {x: 4, y: 4}")
        let marker = four - three
        XCTAssertGreaterThan(marker, 20)
        XCTAssertGreaterThan(Double(corners), 1.8 * Double(marker), "corners \(corners), one marker \(marker)")
    }
}
#endif

#if os(macOS)
extension DrawingEdgeTests {
    /// A chat list that opens at its newest message sets `.defaultScrollAnchor(.bottom)`, the
    /// point (0.5, 1). The anchor reached the library's own scroll views, so anything wider than
    /// the page first drew scrolled to its middle, its start cut off.
    func testAHostsBottomScrollAnchorDoesNotMoveTheLibrarysScrollViews() throws {
        let note = "A long note that makes this table much wider than the page it is drawn in"
        let programs = [
            "Table": #"root = Col([Table(["Fruit", "Count", "Notes"], [["Apples", 3, "\#(note)"], ["Cherries", 140, "\#(note)"]])])"#,
            "Markdown table": #"root = Col([Markdown("| Fruit | Count | Price | State | Origin | Season | Colour | Weight | Grade | Buyer |\n|---|---|---|---|---|---|---|---|---|---|\n| Apples | 120 | 2.40 | Ready | Orchard | Autumn | Crimson | Medium | First | Market |")])"#,
            "Code": #"root = Col([Code("let line = \"\#(note) \#(note)\"", "swift")])"#,
            "Markdown code": #"root = Col([Markdown("```\n\#(note) \#(note)\n```")])"#,
            "Carousel": #"root = Col([Carousel([Card([Text("One")]), Card([Text("Two")]), Card([Text("Three")]), Card([Text("Four")]), Card([Text("Five")])])])"#,
            "SegmentedControl": #"root = Col([SegmentedControl($pick, ["A first long choice", "A second long choice", "A third long choice", "A fourth long choice", "A fifth long choice"])])"# + "\n$pick = \"A first long choice\"",
        ]
        for (name, source) in programs {
            let drawn = Drawn(source, width: 398, height: 420, scrollAnchor: .bottom)
            let wide = try drawn.scrollViews().filter { ($0.documentView?.frame.width ?? 0) > $0.contentSize.width + 1 }
            XCTAssertFalse(wide.isEmpty, "\(name): nothing scrolls sideways")
            for scroll in wide {
                XCTAssertEqual(scroll.contentView.bounds.origin.x, 0, accuracy: 0.5, "\(name) starts scrolled sideways")
            }
        }
    }
}
#endif
