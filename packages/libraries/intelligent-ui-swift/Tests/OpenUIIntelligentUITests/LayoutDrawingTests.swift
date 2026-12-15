// Col, Row, Box, Card, Divider and Spacer drawn from OpenUI Lang programs,
// with the frames SwiftUI laid out (the runtime's render observer, read with
// `@testable import`) and the pixels it drew.
// Programs give each placement its own statement.
#if os(macOS)
@testable import OpenUI
import SwiftUI
import XCTest
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI

@MainActor
final class LayoutDrawingTests: XCTestCase {
    func testMixedLayoutDrawsPanelsRuleAndFreeSpace() throws {
        let drawn = Drawn("""
        root = Col([Card([Row([left, Spacer(), right])], "outline", 0, 2), Divider()], 1)
        left = Box([], "col", 0, 0, "#ff0000", null, false, 20, 10)
        right = Box([], "col", 0, 0, "#ff0000", null, false, 20, 10)
        """, width: 240, height: 160)
        XCTAssertEqual(drawn.mounted, ["Col": 1, "Card": 1, "Row": 1, "Box": 2, "Spacer": 1, "Divider": 1])
        XCTAssertEqual(try drawn.frame(0), CGRect(x: 0, y: 0, width: 240, height: 28))
        XCTAssertEqual(try drawn.frame(0, 0, 0), CGRect(x: 9, y: 9, width: 20, height: 10))
        XCTAssertEqual(try drawn.frame(0, 0, 2).maxX, 231)
        XCTAssertEqual(try drawn.frame(0, 0, 1).width, 166, "the Spacer takes the free space")
        XCTAssertEqual(try drawn.frame(1), CGRect(x: 0, y: 32, width: 240, height: 1))
        // Against a swatch, not 255: a wide-gamut display reads #ff0000 back as about (241, 75, 60).
        let red = try drawn.pixel(15, 14)
        XCTAssert(red.isClose(to: try swatch(.hex(0xff0000), over: .white)), "\(red)")
    }

    func testADividerInARowTakesTheWidthItsSiblingsLeave() throws {
        let drawn = Drawn("""
        root = Row([a, Divider(), b], 2)
        a = Text("left")
        b = Text("right")
        """, width: 240, height: 80)
        let left = try drawn.frame(0), rule = try drawn.frame(1), right = try drawn.frame(2)
        XCTAssertLessThan(left.height, 30, "the word stays on one line")
        XCTAssertLessThan(right.height, 30, "the word stays on one line")
        XCTAssertEqual(right.maxX, 240)
        XCTAssertEqual(rule.width, 240 - left.width - right.width - 16, accuracy: 0.5, "the rule fills the rest")
    }

    func testFlowSpacesBlocksLikeAnArticleAndExplicitGapWins() throws {
        let drawn = Drawn("""
        root = Col([Divider(), Divider(), nested, explicit])
        nested = Box([Divider(), Divider()])
        explicit = Col([Divider(), Divider()], 0)
        """, height: 300)
        func distance(_ a: [Int], _ b: [Int]) throws -> CGFloat {
            let first = try XCTUnwrap(drawn.node(at: a).flatMap { drawn.recorder.frames[$0.id] })
            let second = try XCTUnwrap(drawn.node(at: b).flatMap { drawn.recorder.frames[$0.id] })
            return second.minY - first.maxY
        }
        XCTAssertEqual(try distance([0], [1]), 24, "spaceSection between blocks")
        XCTAssertEqual(try distance([1], [2]), 24)
        XCTAssertEqual(try distance([2, 0], [2, 1]), 12, "spaceGroup inside a nested flow")
        XCTAssertEqual(try distance([3, 0], [3, 1]), 0, "an explicit gap wins")
    }

    func testRowsAlignJustifyAndWrapInSourceOrder() throws {
        let drawn = Drawn("""
        root = Col([Row([a1, b1]), Row([a2, b2], 1, "end", "between"), Row([a3, b3, a4], 1, "start", "center", true)], 0)
        a1 = Box([], null, null, null, "red", null, null, 42, 10)
        b1 = Box([], null, null, null, "blue", null, null, 40, 20)
        a2 = Box([], null, null, null, "red", null, null, 42, 10)
        b2 = Box([], null, null, null, "blue", null, null, 40, 20)
        a3 = Box([], null, null, null, "red", null, null, 42, 10)
        b3 = Box([], null, null, null, "blue", null, null, 40, 20)
        a4 = Box([], null, null, null, "red", null, null, 42, 10)
        """, width: 100)
        XCTAssertEqual(try drawn.frame(0, 0).origin, CGPoint(x: 0, y: 5), "a Row centres its items")
        XCTAssertEqual(try drawn.frame(0, 1).minX, 50, "with an 8-point gap")
        XCTAssertEqual(try drawn.frame(1, 0).minY, 30)
        XCTAssertEqual(try drawn.frame(1, 1).maxX, 100)
        XCTAssertEqual(try drawn.frame(2, 0).origin, CGPoint(x: 7, y: 40))
        XCTAssertEqual(try drawn.frame(2, 2).origin, CGPoint(x: 29, y: 64), "the third item wraps")
    }

    func testBoxResolvesLengthsFlexAndColumnWrappingInsideItsBorderBox() throws {
        let drawn = Drawn("""
        root = Col([panel], 0, "end")
        panel = Box([t1, t2, t3], "col", 1, 1, "canvas", "md", true, "50%", 50, null, "center", "end", true)
        t1 = Box([], null, null, null, "red", null, null, "1em", 18)
        t2 = Box([], null, null, null, "red", null, null, "1em", 18)
        t3 = Box([], null, null, null, "red", null, null, "1em", 18)
        """, width: 240)
        XCTAssertEqual(try drawn.frame(0), CGRect(x: 120, y: 0, width: 120, height: 50))
        XCTAssertEqual(try drawn.frame(0, 0), CGRect(x: 143.5, y: 5, width: 16, height: 18))
        XCTAssertEqual(try drawn.frame(0, 2), CGRect(x: 200.5, y: 27, width: 16, height: 18))
        // In a stretched Row, a flex basis of zero overrides the given width.
        let flex = Drawn("""
        root = Col([Row([fixed, one, two], 0)])
        fixed = Box([], null, null, null, null, null, null, 60, 10)
        one = Box([], null, null, null, null, null, null, 200, 10, 1)
        two = Box([], null, null, null, null, null, null, null, 10, 2)
        """, width: 240)
        XCTAssertEqual(try flex.frame(0, 1).width, 60)
        XCTAssertEqual(try flex.frame(0, 2).width, 120)
    }

    func testFlexRespectsBorderBoxMinimumAndKeepsNumericWidthsWhenCrowded() throws {
        let drawn = Drawn("""
        root = Col([Row([padded, plain], 0), Row([fixed, flexible], 0), Box([padded2, plain2], "row", 0, 0, null, null, false, 20)])
        padded = Box([], null, 0, 2, null, null, true, null, 20, 1)
        plain = Box([], null, 0, 0, null, null, false, null, 20, 1)
        padded2 = Box([], null, 0, 2, null, null, true, null, 20, 1)
        plain2 = Box([], null, 0, 0, null, null, false, null, 20, 1)
        fixed = Box([], null, 0, 0, null, null, false, 80, 10)
        flexible = Box([], null, 0, 0, null, null, false, "80px", 10)
        """, width: 100)
        XCTAssertEqual(try drawn.frame(0, 0).width, 50)
        XCTAssertEqual(try drawn.frame(0, 1).width, 50)
        XCTAssertEqual(try drawn.frame(1, 0).width, 80, "a numeric width does not shrink")
        XCTAssertEqual(try drawn.frame(1, 1).width, 20)
        XCTAssertEqual(try drawn.frame(2, 1).minX, 18, "the bordered Box keeps its padding and border")
        XCTAssertEqual(try drawn.frame(2, 1).width, 2)
    }

    func testCardPaddingFollowsViewportAndNestingAndExplicitPaddingWins() throws {
        let source = """
        root = Col([Card([Card([Divider()]), Card([Divider()], "soft", 0, 1)])])
        """
        for (width, outer) in [(640, 17), (641, 21)] as [(CGFloat, CGFloat)] {
            let drawn = Drawn(source, width: width)
            XCTAssertEqual(try drawn.frame(0, 0).minX, outer, "width \(width)")
            XCTAssertEqual(try drawn.frame(0, 0, 0).minX, outer + 17, "width \(width)")
            XCTAssertEqual(try drawn.frame(0, 1, 0).minX, outer + 5, "width \(width)")
            XCTAssertEqual(try drawn.frame(0, 1).minY - drawn.frame(0, 0).maxY, 12, "width \(width)")
        }
    }

    func testCardVariantsAndBoxRadiusBorderAndPaddingPaintInBothModes() throws {
        for scheme in [ColorScheme.light, .dark] {
            let drawn = Drawn("""
            root = Col([Card([], "outline"), Card([], "soft"), Box([tile], null, 0, 1, "#ff0000", "md", true, 40, 40)], 0)
            tile = Box([], null, null, null, "#0000ff", null, null, 50, 50)
            """, width: 80, height: 150, colorScheme: scheme)
            let theme = IntelligentTheme.forScheme(scheme)
            let backdrop: SwiftUI.Color = scheme == .dark ? .black : .white
            let blank = try swatch(ThemeColor(red: 0, green: 0, blue: 0, alpha: 0), over: backdrop)
            XCTAssert(try drawn.pixel(40, 12).isClose(to: swatch(theme.canvas, over: backdrop)),
                      "\(scheme) an outline Card fills the canvas")
            XCTAssert(try drawn.pixel(40, 46).isClose(to: swatch(theme.surface, over: backdrop)),
                      "\(scheme) a soft Card fills the surface wash")
            let box = try drawn.frame(2)
            let y = box.minY
            XCTAssertEqual(try drawn.pixel(0.5, y + 0.5), blank, "\(scheme) the md radius rounds the corner")
            XCTAssert(try drawn.pixel(20, y + 2).isClose(to: swatch(.hex(0xff0000), over: backdrop)),
                      "\(scheme) the padding shows the red background")
            XCTAssert(try drawn.pixel(20, y + 10).isClose(to: swatch(.hex(0x0000ff), over: backdrop)),
                      "\(scheme) the tile")
            XCTAssertEqual(try drawn.pixel(41, y + 15), blank, "\(scheme) the Box clips its 50-point tile")
        }
    }

    func testDividerUsesTheSeparatorAndOnColorReachesDescendantTokens() throws {
        let drawn = Drawn("""
        root = Col([Divider(), Box([inner], null, 0, 0, "#000"), outer], 0)
        inner = Box([], null, null, null, "muted", null, null, 20, 10)
        outer = Box([], null, null, null, "muted", null, null, 20, 10)
        """, width: 240)
        // The separator is ink at 6%.
        XCTAssert(try drawn.pixel(100, 0.5).isClose(to: swatch(IntelligentTheme.separator(.light), over: .white)))
        // On black, ink is white, so muted is white at 72%.
        XCTAssert(try drawn.pixel(5, 6).isClose(to: swatch(ThemeColor.hex(0xffffff).mixedWithTransparent(0.72), over: .black)))
        // Outside it, muted is the theme's dark ink at 72%.
        XCTAssert(try drawn.pixel(5, 16).isClose(to: swatch(IntelligentTheme.light.muted, over: .white)))
    }

    func testRelativeLengthsUseTheViewportFontAndContainingBlock() throws {
        let drawn = Drawn("""
        root = Col([Card([Box([tile, rem, percent], "row", 0, 0, null, null, false, "50%", 40)], "outline", 0, 0)])
        tile = Box([], null, null, null, null, null, false, "10vw", "10vh")
        rem = Box([], null, null, null, null, null, false, "2rem", "1em")
        percent = Box([], null, null, null, null, null, false, "20%", "50%")
        """, width: 402, height: 200)
        XCTAssertEqual(try drawn.frame(0, 0, 0).width, 40.2, accuracy: 0.01)
        XCTAssertEqual(try drawn.frame(0, 0, 0).height, 20)
        XCTAssertEqual(try drawn.frame(0, 0, 1).size, CGSize(width: 32, height: 14), "em is the Card's 14 points")
        XCTAssertEqual(try drawn.frame(0, 0, 2).size, CGSize(width: 40, height: 20))
    }

    func testEachDrawsEveryItem() throws {
        let drawn = Drawn("""
        root = Col(@Each([1,2], "i", Box([],null,0,0,"red",null,null,10,10)), 0)
        """, width: 100)
        XCTAssertEqual(drawn.frames("Box").sorted { $0.minY < $1.minY }, [CGRect(x: 0, y: 0, width: 10, height: 10),
                                             CGRect(x: 0, y: 10, width: 10, height: 10)])
    }

    func testAdjacentScalarChildrenDrawAsOneText() throws {
        let drawn = Drawn(#"root = Col(["Hello", 42, true, Divider(), "World"])"#)
        XCTAssertEqual(try drawn.visibleText(), ["Hello42true", "World"])
    }

    func testColumnGrowFreezesAtContentMinimum() throws {
        for (height, first, second) in [(20, 40, 0), (60, 40, 20), (100, 50, 50)] as [(Int, CGFloat, CGFloat)] {
            let drawn = Drawn("""
            root = Col([Box([first, second], "col", 0, 0, null, null, null, 100, \(height))], 0)
            first = Box([Box([], null, 0, 0, "red", null, null, 10, 40)], null, 0, 0, null, null, null, null, null, 1)
            second = Box([], null, 0, 0, null, null, null, null, null, 1)
            """)
            XCTAssertEqual(try drawn.frame(0, 0).height, first, "height \(height)")
            XCTAssertEqual(try drawn.frame(0, 1), CGRect(x: 0, y: first, width: 100, height: second), "height \(height)")
        }
    }

    func testPercentageInAutoHeightRowAndColumnUsesAuto() throws {
        let drawn = Drawn("""
        root = Col([Row([tall1, half1], 0), Col([tall2, half2], 0), Divider()], 0)
        tall1 = Box([], null, 0, 0, null, null, null, 10, 80)
        half1 = Box([], null, 0, 0, "red", null, null, 10, "50%")
        tall2 = Box([], null, 0, 0, null, null, null, 10, 80)
        half2 = Box([], null, 0, 0, "red", null, null, 10, "50%")
        """, height: 220)
        XCTAssertEqual(try drawn.frame(0, 1), CGRect(x: 10, y: 40, width: 10, height: 0))
        XCTAssertEqual(try drawn.frame(1, 1), CGRect(x: 0, y: 160, width: 10, height: 0))
        XCTAssertEqual(try drawn.frame(2).minY, 160)
    }

    func testEmUsesTheCardFontSize() throws {
        let drawn = Drawn("""
        root = Col([outer, Card([inner])], 0)
        outer = Box([], null, 0, 0, "red", null, null, "2em", "1em")
        inner = Box([], null, 0, 0, "red", null, null, "2em", "1em")
        """)
        XCTAssertEqual(try drawn.frame(0).size, CGSize(width: 32, height: 16))
        XCTAssertEqual(try drawn.frame(1, 0).size, CGSize(width: 28, height: 14))
    }

    func testRootColDrawsTheThemeInkInDarkMode() throws {
        let drawn = Drawn(#"root = Col(["Ink"])"#, colorScheme: .dark)
        XCTAssertEqual(try drawn.visibleText(), ["Ink"])
        // The text is the dark theme's light ink, not the system's.
        let bitmap = try drawn.bitmap()
        var brightest = 0
        for x in 0..<(bitmap.pixelsWide / 4) {
            for y in 0..<(bitmap.pixelsHigh / 20) {
                if let c = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) {
                    brightest = max(brightest, Int(c.redComponent * 255))
                }
            }
        }
        XCTAssertGreaterThan(brightest, 200)
    }
}
#endif
