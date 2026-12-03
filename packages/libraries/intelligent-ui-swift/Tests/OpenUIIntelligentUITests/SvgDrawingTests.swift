// Svg and its shapes drawn from OpenUI Lang programs through the public API,
// read back as pixels and frames. Ported from openui-rs's SvgDrawingTests:
// the programs and the points checked are theirs, in a window whose 240-point
// column matches a 0 0 240 160 viewBox, so a drawing unit is a point.
#if os(macOS)
import Foundation
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class SvgDrawingTests: XCTestCase {
    private let white = Pixel(r: 255, g: 255, b: 255, a: 255)

    /// A colour as the window shows it over white (the window's colour space is not sRGB).
    private func hex(_ value: UInt32, opacity: Double = 1) throws -> Pixel {
        try swatch(ThemeColor.hex(value).mixedWithTransparent(opacity), over: .white)
    }

    private func draw(_ source: String, width: CGFloat = 240, height: CGFloat = 200,
                      colorScheme: ColorScheme = .light) throws -> Drawn {
        let drawn = Drawn(source, width: width, height: height, colorScheme: colorScheme)
        XCTAssertEqual(try drawn.frame(0).origin, .zero, "the drawing starts at the window's corner")
        return drawn
    }

    private func assertColor(_ drawn: Drawn, _ x: CGFloat, _ y: CGFloat, _ expected: Pixel, _ what: String,
                             within tolerance: Int = 16, file: StaticString = #filePath, line: UInt = #line) throws {
        let pixel = try drawn.pixel(x, y)
        XCTAssert(pixel.isClose(to: expected, within: tolerance), "\(what) at (\(x), \(y)): \(pixel)", file: file, line: line)
    }

    private func assertClear(_ drawn: Drawn, _ x: CGFloat, _ y: CGFloat, _ what: String,
                             file: StaticString = #filePath, line: UInt = #line) throws {
        try assertColor(drawn, x, y, white, what, within: 2, file: file, line: line)
    }

    /// The columns in a band of rows that hold a reddish pixel.
    private func redColumns(_ drawn: Drawn, rows: ClosedRange<CGFloat>) throws -> [Int] {
        let rep = try drawn.bitmap()
        let scale = CGFloat(rep.pixelsWide) / drawn.window.frame.width
        return (0..<Int(drawn.window.frame.width)).filter { x in
            stride(from: rows.lowerBound, through: rows.upperBound, by: 1).contains { y in
                guard let color = rep.colorAt(x: Int(CGFloat(x) * scale), y: Int(y * scale))?.usingColorSpace(.sRGB) else { return false }
                return color.redComponent > 0.6 && color.greenComponent < 0.5 && color.blueComponent < 0.5
            }
        }
    }

    func testADrawingWithEveryShapeDrawsEachOne() throws {
        let drawn = try draw(#"""
        root = Col([Svg([Circle(30, 30, 20, "#ff0000"), Ellipse(90, 30, 25, 15, "#00ff00"), Rect(130, 10, 40, 40, "#0000ff", null, null, null, 6), Line(190, 10, 230, 50, "#ff00ff", 8), Path("M 10 80 L 50 80 L 50 120 Z", "#00ffff"), Polyline("70,100 110,100", null, "#808000", 8), Polygon("130,80 170,80 170,120 130,120", "#800080"), SvgText("WWW", 190, 110, 24, "#008000"), G([Rect(0, 0, 20, 20, "#ff8000")], "translate(10 130)")], "0 0 240 160", "Every shape")], 0)
        """#)
        XCTAssertEqual(drawn.mounted["Svg"], 1)
        XCTAssertEqual(drawn.mounted["Circle"], nil, "shapes are parts the drawing paints")
        XCTAssertEqual(try drawn.frame(0), CGRect(x: 0, y: 0, width: 240, height: 160))
        try assertColor(drawn, 30, 30, try hex(0xff0000), "Circle")
        try assertClear(drawn, 30, 52, "Outside the circle")
        try assertColor(drawn, 90, 30, try hex(0x00ff00), "Ellipse")
        try assertColor(drawn, 110, 30, try hex(0x00ff00), "Ellipse along its long radius")
        try assertClear(drawn, 90, 48, "Beyond the ellipse's short radius")
        try assertColor(drawn, 150, 30, try hex(0x0000ff), "Rect")
        try assertClear(drawn, 130.5, 10.5, "Rect's rounded corner")
        try assertColor(drawn, 210, 30, try hex(0xff00ff), "Line")
        try assertClear(drawn, 225, 15, "Beside the line")
        try assertColor(drawn, 42, 88, try hex(0x00ffff), "Path")
        try assertClear(drawn, 15, 115, "Outside the path's triangle")
        try assertColor(drawn, 90, 100, try hex(0x808000), "Polyline")
        try assertClear(drawn, 90, 90, "Polyline is not filled")
        try assertColor(drawn, 150, 100, try hex(0x800080), "Polygon")
        XCTAssert(try drawn.hasInk(CGRect(x: 190, y: 92, width: 40, height: 16)), "SvgText draws its letters")
        try assertClear(drawn, 210, 70, "Above the text's line")
        try assertColor(drawn, 20, 140, try hex(0xff8000), "G's rect, translated")
        try assertClear(drawn, 5, 5, "G's rect without the translation")
    }

    func testShapesDefaultToTheInkColourAndFollowTheMode() throws {
        for scheme in [ColorScheme.light, .dark] {
            let theme = scheme == .dark ? IntelligentTheme.dark : .light
            let background = scheme == .dark ? SwiftUI.Color.black : .white
            let drawn = try draw(#"""
            root = Col([Svg([Circle(30, 30, 20), Line(60, 30, 120, 30), Circle(170, 30, 20, null, "info", 4)], "0 0 240 160")], 0)
            """#, colorScheme: scheme)
            let page = try swatch(ThemeColor(red: 0, green: 0, blue: 0, alpha: 0), over: background)
            try assertColor(drawn, 30, 30, try swatch(theme.ink, over: background), "Filled by default in \(scheme)")
            try assertColor(drawn, 90, 30, try swatch(theme.ink, over: background), "Line stroked by default in \(scheme)")
            try assertColor(drawn, 170, 30, page, "Circle with only a stroke stays unfilled in \(scheme)", within: 2)
            try assertColor(drawn, 170, 10, try swatch(theme.info, over: background), "Its stroke in \(scheme)")
        }
    }

    func testViewBoxScalesAndCentresTheDrawing() throws {
        // A 0 0 24 16 viewBox in the 240-point column: ten points a unit.
        let drawn = try draw(#"""
        root = Col([Svg([Rect(2, 2, 4, 4, "#ff0000"), Circle(18, 8, 3, "#0000ff")], "0 0 24 16")], 0)
        """#)
        XCTAssertEqual(try drawn.frame(0), CGRect(x: 0, y: 0, width: 240, height: 160))
        try assertColor(drawn, 21, 21, try hex(0xff0000), "Rect's top left, scaled")
        try assertColor(drawn, 59, 59, try hex(0xff0000), "Rect's bottom right, scaled")
        try assertClear(drawn, 63, 40, "Past the scaled rect")
        try assertColor(drawn, 180, 80, try hex(0x0000ff), "Circle's centre, scaled")
        try assertColor(drawn, 180, 55, try hex(0x0000ff), "Circle's top, scaled")
        try assertClear(drawn, 180, 46, "Above the scaled circle")
        // A width centres the drawing and the viewBox fits inside it.
        let fitted = try draw(#"""
        root = Col([Svg([Rect(0, 0, 100, 100, "#ff0000")], "0 0 100 100", null, 100, 50)], 0)
        """#)
        // A 100 x 50 box centred in 240 points; the square fits its height, centred: x 95 to 145.
        try assertColor(fitted, 120, 25, try hex(0xff0000), "Centre of the fitted square")
        try assertColor(fitted, 96, 25, try hex(0xff0000), "Fitted square's left edge")
        try assertClear(fitted, 93, 25, "Left of the fitted square")
        try assertClear(fitted, 147, 25, "Right of the fitted square")
    }

    func testPathDataUpstreamAcceptsDrawsAndMalformedDataDrawsNothing() throws {
        let square = "M 20 20 h 40 v 40 h -40 z"
        let arc = "M 100 40 A 20 20 0 1 1 140 40 A 20 20 0 1 1 100 40 Z"
        let curve = "M180 20 C 180 20 220 20 220 20 S 220 60 220 60 L 180 60 Z"
        let drawn = try draw(#"""
        root = Col([Svg([Path("\#(square)", "#ff0000"), Path("\#(arc)", "#00ff00"), Path("\#(curve)", "#0000ff"), Path("M 20 100 L 60 100 L 60 140 L 20 140 Z 9", "#ff0000"), Path("M 100 100 L 140 100 L 140 140 L", "#ff0000"), Path("M 180 100 L 220 100 X 220 140 Z", "#ff0000"), Path("M 100 120 L 2", "#ff0000"), Path("L 180 120 L 220 140", "#ff0000", "#ff0000")], "0 0 240 160")], 0)
        """#)
        try assertColor(drawn, 40, 40, try hex(0xff0000), "Relative lines")
        try assertColor(drawn, 120, 40, try hex(0x00ff00), "Arcs")
        try assertColor(drawn, 200, 40, try hex(0x0000ff), "Curves")
        // A stray number after the last command, a cut-off command, a letter
        // that is not a command, data with no moveto: each draws nothing.
        try assertClear(drawn, 40, 120, "Path whose last command has a stray number")
        try assertClear(drawn, 120, 120, "Path cut off mid-stream")
        try assertClear(drawn, 120, 110, "Path cut off mid-stream, upper half")
        try assertClear(drawn, 200, 110, "Path with a letter that is not a command")
        try assertClear(drawn, 200, 130, "Path that does not start with a moveto")
    }

    func testAPathStreamedInDrawsNothingWhileItsLastCommandIsCutOff() throws {
        let d = "M 20 20 L 220 20 L 220 140 L 20 140 Z"
        let drawn = try draw(##"root = Col([Svg([Path("M", "#ff0000")], "0 0 240 160")], 0)"##)
        var cutOff: [String] = []
        for end in 1...d.count {
            let prefix = String(d.prefix(end))
            drawn.update(##"root = Col([Svg([Path("\##(prefix)", "#ff0000")], "0 0 240 160")], 0)"##, streaming: true)
            if SvgAttributes.pathData(prefix) == nil {
                // Inside the triangle the first three points make: nothing,
                // even once those points are whole.
                try assertClear(drawn, 200, 40, "Cut-off prefix \(prefix)")
                cutOff.append(prefix)
            } else if prefix.count >= "M 20 20 L 220 20 L 220 140".count {
                try assertColor(drawn, 200, 40, try hex(0xff0000), "Whole prefix \(prefix)")
            }
        }
        XCTAssert(cutOff.contains("M 20 20 L 220 20 L 220 140 L 2"))
        XCTAssert(cutOff.contains("M 20 20 L 220 20 L 220 140 L"))
        drawn.update(##"root = Col([Svg([Path("\##(d)", "#ff0000")], "0 0 240 160")], 0)"##)
        try assertColor(drawn, 60, 100, try hex(0xff0000), "The whole path")
    }

    func testAttributesUpstreamRejectsAreIgnored() throws {
        let drawn = try draw(#"""
        root = Col([Svg([G([Rect(0, 0, 40, 40, "#ff0000")], "rotate( 90 80)"), G([Rect(60, 0, 40, 40, "#00ff00")], "translate(0x10)", 0.5), Circle(150, 20, 20, "url(#evil)"), Circle(210, 20, 20, "#0000ff", "var(--x)", 6), Polygon("20,80 60,80 60,120 a", "#ff0000"), Polyline("80,100 120,100", null, "#ff00ff", 8), Rect(140, 80, 40, 40, "#0000ff", null, null, null, -5)], "0 0 240 160")], 0)
        """#)
        // A group transform with the wrong argument count, or one a browser cannot read, is dropped.
        try assertColor(drawn, 20, 20, try hex(0xff0000), "Group with a dropped transform")
        // Its opacity still applies: half green over white.
        try assertColor(drawn, 80, 20, try hex(0x00ff00, opacity: 0.5), "Half-opaque group", within: 6)
        // A refused fill is none; with no stroke nothing draws.
        try assertClear(drawn, 150, 20, "Circle with a refused fill")
        // A refused stroke is no stroke; the fill stays.
        try assertColor(drawn, 210, 20, try hex(0x0000ff), "Circle with a refused stroke")
        try assertClear(drawn, 210, 41, "No stroke outside the circle")
        // Points upstream refuses draw nothing.
        try assertClear(drawn, 50, 100, "Polygon with refused points")
        try assertColor(drawn, 100, 100, try hex(0xff00ff), "Polyline with accepted points")
        // A negative rx is ignored: square corners.
        try assertColor(drawn, 141, 81, try hex(0x0000ff), "Rect with a negative rx")
    }

    func testGroupTransformAndOpacityApplyToTheGroupAsOnePicture() throws {
        let drawn = try draw(#"""
        root = Col([Svg([G([Rect(0, 0, 40, 40, "#0000ff"), Rect(20, 0, 40, 40, "#0000ff")], "translate(10 10)", 0.5), G([Rect(0, 0, 20, 20, "#ff0000")], "rotate(45 130 30) translate(120 20)"), Circle(200, 30, 20, "#00ff00", "#00ff00", 10, 0.5)], "0 0 240 160")], 0)
        """#)
        // Where the group's two rects overlap the picture is still half opaque, not three quarters.
        let half = try hex(0x0000ff, opacity: 0.5)
        try assertColor(drawn, 20, 30, half, "One rect of the group", within: 6)
        try assertColor(drawn, 40, 30, half, "Where the group's rects overlap", within: 6)
        try assertClear(drawn, 5, 5, "Before the group's translation")
        // Rotated 45 degrees about its centre, the square reaches out to its diagonal.
        try assertColor(drawn, 130, 30 - 13, try hex(0xff0000), "Rotated square's top corner")
        try assertClear(drawn, 121, 21, "Rotated square's old corner")
        // A shape's fill and stroke share one opacity.
        try assertColor(drawn, 200, 30 - 20, try hex(0x00ff00, opacity: 0.5), "Fill under stroke", within: 6)
    }

    func testSvgTextAnchorSetsWhichEndSitsOnXAndItsBaselineOnY() throws {
        let drawn = try draw(#"""
        root = Col([Svg([SvgText("MMMM", 120, 40, 20, "#ff0000"), SvgText("MMMM", 120, 80, 20, "#ff0000", "middle"), SvgText("MMMM", 120, 120, 20, "#ff0000", "end")], "0 0 240 160")], 0)
        """#)
        func span(_ baseline: CGFloat) throws -> (CGFloat, CGFloat) {
            let columns = try redColumns(drawn, rows: (baseline - 13)...(baseline - 1))
            let first = try XCTUnwrap(columns.first), last = try XCTUnwrap(columns.last)
            return (CGFloat(first), CGFloat(last + 1))
        }
        let start = try span(40), middle = try span(80), end = try span(120)
        XCTAssertEqual(start.0, 120, accuracy: 3, "start begins at x")
        XCTAssertEqual((middle.0 + middle.1) / 2, 120, accuracy: 3, "middle centres on x")
        XCTAssertEqual(end.1, 120, accuracy: 3, "end finishes at x")
        // The baseline sits on y: nothing of these capitals hangs below it.
        XCTAssert(try redColumns(drawn, rows: 42...49).isEmpty)
        XCTAssertFalse(try redColumns(drawn, rows: 36...39).isEmpty, "the capitals stand on the baseline")
    }

    func testDrawingsSizeLikeUpstream() throws {
        let drawn = Drawn(#"""
        root = Col([Svg([], "0 0 100 50"), Svg([], "0 0 100 50", null, 120), Svg([], "0 0 100 50", null, null, 30), Svg([], "garbage"), Svg([], "0 0 -5 5"), Svg([], "0 0 100 50", null, "50%", "auto")], 0)
        """#, width: 400, height: 900)
        // No width: the column, up to max(280, 1.5 x 100), with the viewBox's ratio.
        XCTAssertEqual(try drawn.frame(0), CGRect(x: 0, y: 0, width: 400, height: 140))
        // A width is used as given; the drawing is centred in its column.
        XCTAssertEqual(try drawn.frame(1).height, 60)
        // A height is used as given with the column-capped width.
        XCTAssertEqual(try drawn.frame(2).height, 30)
        // A viewBox upstream refuses becomes 0 0 100 100.
        XCTAssertEqual(try drawn.frame(3).height, 280)
        // A viewBox a browser ignores leaves no ratio: CSS's 150.
        XCTAssertEqual(try drawn.frame(4).height, 150)
        // A percentage width is of the column; height auto keeps the ratio.
        XCTAssertEqual(try drawn.frame(5).height, 100)
    }

    func testAShapeOutsideAnSvgDrawsInItsOwnHundredGridDrawing() throws {
        let drawn = Drawn(#"""
        root = Col([Circle(50, 50, 25, "#ff0000"), G([Rect(0, 0, 50, 50, "#0000ff")], "translate(50 0)"), SvgText("MMM", 50, 60, 30, "#ff0000", "middle")], 0)
        """#, width: 300, height: 600)
        let circle = try drawn.frame(0), group = try drawn.frame(1), text = try drawn.frame(2)
        XCTAssertEqual([circle.height, group.height, text.height], [160, 160, 160])
        // 160 points wide, centred in the 300-point column: 1.6 points per unit.
        try assertColor(drawn, circle.midX, circle.minY + 80, try hex(0xff0000), "Standalone circle")
        try assertClear(drawn, circle.midX, circle.minY + 80 - 45, "Outside the standalone circle")
        try assertColor(drawn, group.midX + 40, group.minY + 40, try hex(0x0000ff), "Standalone group")
        try assertClear(drawn, group.midX - 40, group.minY + 40, "Standalone group's translation")
        let columns = try redColumns(drawn, rows: (text.minY + 80)...(text.minY + 94))
        let first = try XCTUnwrap(columns.first), last = try XCTUnwrap(columns.last)
        XCTAssertEqual(CGFloat(first + last + 1) / 2, text.midX, accuracy: 3, "Standalone text centres on its x")
    }

    func testShapesOutsideTheViewBoxStillShow() throws {
        let drawn = try draw(#"""
        root = Col([Svg([Rect(-50, 0, 50, 50, "#ff0000"), Rect(0, 0, 100, 100, "#0000ff")], "0 0 100 100", null, 100)], 0)
        """#)
        try assertColor(drawn, 120, 50, try hex(0x0000ff), "Inside the viewBox")
        // overflow: visible, as upstream's style sets it.
        try assertColor(drawn, 45, 25, try hex(0xff0000), "Left of the drawing")
    }

    func testNoneFillOrStrokePaintsNothing() throws {
        let drawn = try draw(#"""
        root = Col([Svg([Circle(40, 40, 20, "none", "#ff0000", 4), Rect(100, 10, 60, 60, "none", "#0000ff", 4), SvgText("WWW", 180, 60, 24, "none"), Circle(40, 120, 20, "#0000ff", "none", 6)], "0 0 240 160")], 0)
        """#)
        try assertColor(drawn, 40, 20, try hex(0xff0000), "The ring")
        try assertClear(drawn, 40, 40, "The ring's centre")
        try assertColor(drawn, 130, 10, try hex(0x0000ff), "The rect's outline")
        try assertClear(drawn, 130, 40, "The rect's inside")
        XCTAssertFalse(try drawn.hasInk(CGRect(x: 176, y: 30, width: 64, height: 40)), "Text with fill none")
        try assertColor(drawn, 40, 120, try hex(0x0000ff), "Fill with stroke none")
        try assertClear(drawn, 40, 98, "No stroke outside the fill")
    }

    func testStateMovesAShape() throws {
        let drawn = try draw(#"""
        $x = 30
        root = Col([Svg([Circle($x, 30, 20, "#ff0000")], "0 0 240 160")], 0)
        """#)
        try assertColor(drawn, 30, 30, try hex(0xff0000), "At its first place")
        drawn.update(#"""
        $x = 30
        root = Col([Svg([Circle($x + 100, 30, 20, "#ff0000")], "0 0 240 160")], 0)
        """#)
        try assertClear(drawn, 30, 30, "Gone from its first place")
        try assertColor(drawn, 130, 30, try hex(0xff0000), "Moved by the expression")
    }

    func testSvgTextAtAThousandSizesKeepsTheFontCacheBounded() throws {
        // An SvgText's size is the model's; each new one is a font, and the cache keeps a bounded number.
        let labels = (0..<1000).map { ##"SvgText("W", 120, 150, \##(8 + Double($0) / 10), "#0000ff", "middle")"## }
        let drawn = try draw(#"root = Col([Svg([\#(labels.joined(separator: ", "))], "0 0 240 160")], 0)"#)
        XCTAssert(try drawn.hasInk(CGRect(x: 100, y: 120, width: 40, height: 28)), "the labels draw")
        XCTAssertLessThanOrEqual(FontCache.shared.count, FontCache.limit)
    }

    func testExtremeValuesDrawWithoutCrashing() throws {
        let huge = "1e300"
        let drawn = try draw(#"""
        root = Col([Svg([Circle(\#(huge), -\#(huge), \#(huge)), Rect(0, 0, \#(huge), \#(huge), null, "ink", \#(huge), 1, \#(huge)), Path("M 0 0 L \#(huge) \#(huge) A \#(huge) 1e-300 0 1 1 5 5 Z"), Polyline("0,0 \#(huge),-\#(huge) 1e-320,0"), SvgText("Huge", 0, 0, \#(huge)), G([Line(0, 0, 10, 10)], "matrix(0 0 0 0 0 0) scale(\#(huge))"), Rect(0, 0, 10, 10, "#ff0000")], "0 0 0.0000001 0.0000001"), Svg([Rect(0, 0, 10, 10, "#ff0000")], "-100000000000000000000 0 100000000000000000000 100000000000000000000", null, "1000000000px", "1000000000px")], 0)
        """#)
        // The tiny viewBox scales its last rect up to cover the whole drawing.
        try assertColor(drawn, 120, 80, try hex(0xff0000), "The tiny viewBox's rect")
    }

    /// The Drawing group lists upstream's components in upstream's order.
    func testTheDrawingGroupEqualsUpstream() throws {
        let spec = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(IntelligentUI.library.specJSON.utf8)) as? [String: Any])
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/expected-spec", withExtension: "json"))
        let expected = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        func drawing(_ spec: [String: Any]) -> [String]? {
            let groups = spec["componentGroups"] as? [[String: Any]]
            return groups?.first { $0["name"] as? String == "Drawing" }?["components"] as? [String]
        }
        let upstream = try XCTUnwrap(drawing(expected))
        XCTAssertEqual(drawing(spec), upstream)
    }
}
#endif
