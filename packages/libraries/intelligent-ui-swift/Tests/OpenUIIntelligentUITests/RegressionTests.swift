// Regression checks: one test for each bug fixed in the library.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI

@MainActor
final class RegressionTests: XCTestCase {
    /// A donut slice too thin for its pad is drawn as a tapered tip by hand. The tip is measured
    /// from the same centre as the sectors and the pointer: the middle of the plot's frame.
    func testADonutsTaperedTipsAreDrawnAroundThePlotsCentre() throws {
        let size: CGFloat = 200
        XCTAssertEqual(PolarChartGeometry.center(size: size), CGPoint(x: 100, y: 100))
        XCTAssertEqual(PolarChartGeometry.outerRadius(size: size), 90)

        // The track (hole to band) tapers a slice a few degrees wide; find one by its share.
        var found: (PolarChartGeometry, Path)?
        for share in [200.0, 100, 50, 20, 10, 5] where found == nil {
            let rows = #"[{"k": "a", "v": 1000}, {"k": "b", "v": \#(share)}, {"k": "c", "v": 1000}]"#
            let data = try XCTUnwrap(PolarChartData(chartInput(.donut, rows)))
            let geometry = PolarChartGeometry(donut: true, visible: data.slices)
            let outer = PolarChartGeometry.outerRadius(size: size)
            let thin = try XCTUnwrap(geometry.sectors.first { $0.slice.label.text == "b" })
            if let path = thin.collapsedPath(center: PolarChartGeometry.center(size: size),
                                             inner: outer * PolarChartGeometry.hole, outer: outer * PolarChartGeometry.bandInner,
                                             inset: geometry.inset(radius: outer)), !path.isEmpty {
                found = (geometry, path)
            }
        }
        let (geometry, tip) = try XCTUnwrap(found, "no slice tapered")
        let frame = CGRect(x: 0, y: 0, width: size, height: size)
        XCTAssertFalse(tip.isEmpty)
        XCTAssertTrue(frame.contains(tip.boundingRect), "\(tip.boundingRect) is outside the plot")
        // The tip sits on the band where its sector is: the pointer hits the same slice there.
        let middle = CGPoint(x: tip.boundingRect.midX, y: tip.boundingRect.midY)
        XCTAssertEqual(geometry.hit(at: middle, size: size)?.slice.label.text, "b")
    }

    /// Two Forms written inline have no statement name; each keeps its own values.
    func testTwoInlineFormsKeepSeparateValues() throws {
        let drawn = Drawn("""
        root = Col([Card([Form([Input("", "Name")])]), Card([Form([Input("", "Name")])])])
        """)
        try drawn.focus("Input", 0)
        drawn.type("Zebra")
        drawn.settle()
        let text = drawn.screenText
        XCTAssertEqual(text.filter { $0.contains("Zebra") }.count, 1, "\(text)")
    }

    /// A NaN count pads nothing and takes no rows, as JavaScript's `padStart(NaN)` and `slice(0, NaN)`.
    func testPadAndTopTakeANaNCountAsZero() {
        XCTAssertEqual(OIUPad(value: .text("7"), length: .nan, char: nil)(), "7")
        XCTAssertEqual(OIUPad(value: .text("7"), length: 3, char: nil)(), "007")
        let rows: [OpenUIValue] = [.record([("v", .number(1))]), .record([("v", .number(2))])]
        XCTAssertEqual(OIUTop(rows: rows, field: "v", n: .nan, direction: nil)().count, 0)
        XCTAssertEqual(OIUTop(rows: rows, field: "v", n: 1, direction: nil)().count, 1)
    }

    /// A Popover's string slot reads its text as a Text does (upstream's `renderSlot` and Text call
    /// the same `inline()`): the same words, formatting and links.
    func testAPopoversTextReadsAsATextDoes() {
        let samples = [
            "plain words", "**bold** and *italic* and `code`", "__bold__ _italic_ ~~gone~~",
            #"\*not italic\* and \[not a link\](http://a.b)"#, "***both***", "**bold *nested* bold**",
            "[docs](https://example.com) end", "[x](http://a/./b)", "[x](HTTP://Example.com)", "[rel](/relative) [mail](mailto:a@b.c)",
            "a  b\n c", "`a  b`", "*a*b* _a_b_", "**unclosed and *also", "[**bold link**](https://e.com)", "x [a [b](https://e.com) c",
            "snake_case_word and 2*3*4", "~~**mixed**~~", "<b>html</b> &amp; entity", "line one\\\nline two",
            "**a  b** tail", "[one  two](https://e.com)", "  lead **b**  ",
        ]
        func runs(_ value: AttributedString) -> [String] {
            // Adjacent runs with the same marks are one: the two parsers cut plain text differently.
            var merged: [(words: String, marks: String)] = []
            for run in value.runs {
                var marks = ""
                if let intent = run.inlinePresentationIntent { marks += "i\(intent.rawValue)" }
                if let link = run.link { marks += "→\(link.absoluteString)" }
                let words = String(value[run.range].characters)
                if merged.last?.marks == marks { merged[merged.count - 1].words += words } else { merged.append((words, marks)) }
            }
            return merged.map { "\($0.words)|\($0.marks)" }
        }
        func trimmed(_ value: AttributedString) -> AttributedString {
            guard let first = value.characters.firstIndex(where: { $0 != " " }),
                  let last = value.characters.lastIndex(where: { $0 != " " }) else { return AttributedString() }
            return AttributedString(value[first...last])
        }
        for sample in samples {
            let popover = PopoverSlot.inline(sample, allowsLinks: true).reduce(AttributedString(), +)
            let text = InlineText.whitespace(InlineText.parse(sample), preserveLines: false)
            XCTAssertEqual(runs(trimmed(popover)), runs(text), sample.debugDescription)
        }
        // Without links (the trigger), the words and formatting stay and no run links.
        let trigger = PopoverSlot.inline("[**docs**](https://e.com) now", allowsLinks: false)
        XCTAssertEqual(trigger.map { String($0.characters) }, ["docs", " now"])
        XCTAssert(trigger.allSatisfy { $0.runs.allSatisfy { $0.link == nil } })
    }
}
#endif
