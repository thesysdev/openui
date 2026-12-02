// Grid, Carousel and Popover drawn from OpenUI Lang programs through the
// public API. Ported from openui-rs's GridDrawingTests, CarouselDrawingTests,
// PopoverDrawingTests and ContainerClippingTests; the expected frames are theirs.
#if os(macOS)
import AppKit
@testable import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class GridDrawingTests: XCTestCase {
    private func grid(_ props: String, width: CGFloat) -> Drawn {
        Drawn("""
        root = Col([Grid([a, b, c]\(props))], 0)
        a = Box([], null, null, null, "red", null, null, null, 10)
        b = Box([], null, null, null, "blue", null, null, null, 20)
        c = Box([], null, null, null, "red", null, null, null, 10)
        """, width: width)
    }

    func testDefaultGridUsesEqualTracksAndStartsTheNextRowBelowTheTallestCell() throws {
        let drawn = grid("", width: 200)
        XCTAssertEqual(drawn.mounted["Grid"], 1)
        XCTAssertEqual(try drawn.frame(0, 0), CGRect(x: 0, y: 0, width: 94, height: 10))
        XCTAssertEqual(try drawn.frame(0, 1), CGRect(x: 106, y: 0, width: 94, height: 20))
        XCTAssertEqual(try drawn.frame(0, 2), CGRect(x: 0, y: 32, width: 94, height: 10))
    }

    func testGridRoundsClampsAndDropsColumnsAtTheMinimumIncludingGap() throws {
        for (props, width, track) in [
            (", 2.5, null, 1", 308, 100), (", 30, null, 0", 240, 20),
            (", -2, null, 0", 240, 240), (", 4, 100, 1", 308, 100),
            (", 4, 100, 1", 307, 151.5), (", 4, 100, 1", 75, 75),
            (", 2, 10, 0", 200, 100), (", 2, null, 1e308", 200, 100),
            (", 2, 50, 1e308", 200, 200),
        ] as [(String, CGFloat, CGFloat)] {
            XCTAssertEqual(try grid(props, width: width).frame(0, 0).width, track, "Grid(\(props)) at \(width)")
        }
    }

    func testCenteredGridMeasuresOneResponsiveRepetitionOrAllFixedColumns() throws {
        for (minimum, expectedWidth, rows) in [("60", 60, [0, 14, 28]), ("0", 188, [0, 0, 0])] as [(String, CGFloat, [CGFloat])] {
            let drawn = Drawn("""
            root = Col([Grid([a,b,c], 3, \(minimum), 1)], 0, "center")
            a = Box([], null, null, null, "red", null, null, 60, 10)
            b = Box([], null, null, null, "red", null, null, 60, 10)
            c = Box([], null, null, null, "red", null, null, 60, 10)
            """, width: 240)
            let grid = try drawn.frame(0)
            XCTAssertEqual(grid.width, expectedWidth, "minChildWidth \(minimum)")
            XCTAssertEqual(grid.midX, 120)
            for (index, y) in rows.enumerated() {
                XCTAssertEqual(try drawn.frame(0, index).minY, y, "minChildWidth \(minimum), cell \(index)")
            }
        }
    }

    func testStretchedGridCellResolvesPercentageChildAgainstTheRowHeight() throws {
        let drawn = Drawn("""
        root = Col([Grid([Box([child]), tall], 2, null, 0)], 0)
        child = Box([], null, null, null, "red", null, null, null, "50%")
        tall = Box([], null, null, null, "blue", null, null, null, 100)
        """, width: 240)
        XCTAssertEqual(try drawn.frame(0, 0).height, 100)
        XCTAssertEqual(try drawn.frame(0, 0, 0).height, 50)
    }

    func testGridClipsAnOverflowingChild() throws {
        let drawn = Drawn("""
        root = Col([Grid([wide], 1, null, 0)], 0)
        wide = Box([], null, null, null, "#ff0000", null, null, 300, 20)
        """, width: 200, height: 100)
        XCTAssert(try drawn.pixel(100, 10).isClose(to: swatch(.hex(0xff0000), over: .white)))
        // Beyond the 200-point window nothing shows, and the 20-point row ends.
        XCTAssertEqual(try drawn.pixel(100, 30), try drawn.pixel(100, 90))
    }
}

@MainActor
final class CarouselDrawingTests: XCTestCase {
    private func strip(_ props: String = "", width: CGFloat = 320, reduceMotion: Bool? = nil) -> Drawn {
        Drawn("""
        root = Col([Carousel([a, b, c, d]\(props))], 0)
        a = Box([], null, null, null, "blue", null, null, null, 50)
        b = Box([], null, null, null, "blue", null, null, null, 50)
        c = Box([], null, null, null, "blue", null, null, null, 50)
        d = Box([], null, null, null, "blue", null, null, null, 50)
        """, width: width, height: 200, reduceMotion: reduceMotion)
    }

    func testCarouselUsesItemWidthFourPointGapsAndTheViewportCap() throws {
        for (props, viewport, width, gap) in [("", 320, 240, 12), (", 12, 2", 320, 80, 8),
                                               (", 800, -1", 800, 640, 0), (", 640, 1", 200, 170, 4)]
            as [(String, CGFloat, CGFloat, CGFloat)] {
            let drawn = strip(props, width: viewport)
            let first = try drawn.frame(0, 0), second = try drawn.frame(0, 1)
            XCTAssertEqual(first.width, width, "Carousel(\(props)) at \(viewport)")
            XCTAssertEqual(second.minX - first.maxX, gap, "Carousel(\(props)) at \(viewport)")
            XCTAssertEqual(second.minY, first.minY)
        }
    }

    func testArrowClicksAdvanceOneItemAndStopAtTheEnds() throws {
        let drawn = strip(", 140, 2", reduceMotion: true)
        let track = try drawn.frame(0)
        let next = (track.maxX - 25, track.midY), previous = (track.minX + 25, track.midY)
        func offset() throws -> CGFloat { try track.minX - drawn.frame(0, 0).minX }
        XCTAssertEqual(try offset(), 0)
        for (point, target) in [(previous, 0), (next, 148), (next, 264), (next, 264), (previous, 148), (previous, 0)]
            as [((CGFloat, CGFloat), CGFloat)] {
            drawn.click(point.0, point.1)
            drawn.settle(0.5)
            XCTAssertEqual(try offset(), target, accuracy: 1)
        }
    }

    func testCenteredCarouselFitsItsStripWhileStretchedCarouselScrolls() throws {
        for centered in [true, false] {
            let drawn = Drawn("""
            root = Col([Carousel([a,b,c], 120, 1)], 0, "\(centered ? "center" : "stretch")")
            a = Box([], null, null, null, "blue", null, null, null, 50)
            b = Box([], null, null, null, "blue", null, null, null, 50)
            c = Box([], null, null, null, "blue", null, null, null, 50)
            """, width: 240)
            let track = try drawn.frame(0)
            XCTAssertEqual(track.width, centered ? 368 : 240)
            XCTAssertEqual(track.midX, 120)
            XCTAssertEqual(try drawn.frame(0, 0).minX, track.minX)
        }
    }

    func testEachStringIsItsOwnItemAndCardsStretchToTheTallest() throws {
        let drawn = Drawn("""
        root = Col([Carousel(["one", "two", short, tall], 90, 1)])
        short = Card([Box([], null, null, null, "red", null, null, null, 20)], "outline", 0, 0)
        tall = Card([Box([], null, null, null, "red", null, null, null, 60)], "outline", 0, 0)
        """)
        XCTAssertEqual(try drawn.visibleText(), ["one", "two"])
        let first = try drawn.frame(0, 0), second = try drawn.frame(0, 1)
        XCTAssertEqual(first.minX, 188)
        XCTAssertEqual(second.minX, 282)
        XCTAssertEqual(second.height, 62)
        XCTAssertEqual(first.height, second.height)
    }
}

@MainActor
final class PopoverDrawingTests: XCTestCase {
    /// The windows other than the test's own (the popover's panel).
    private func panels(besides drawn: Drawn) -> [NSWindow] {
        NSApp.windows.filter { $0 !== drawn.window && $0.isVisible && $0.className.contains("Popover") }
    }

    func testTriggerTextDrawsAndAClickOpensThePanelAndEscapeClosesIt() throws {
        _ = NSApplication.shared
        let drawn = Drawn(#"root = Col([Popover("Term", "Means **short** things")], 0, "start")"#, width: 300, height: 200)
        XCTAssertEqual(drawn.mounted["Popover"], 1)
        XCTAssertEqual(try drawn.visibleText(), ["Term"])
        XCTAssert(panels(besides: drawn).isEmpty)
        let trigger = try drawn.frame(0)
        drawn.click(trigger.midX, trigger.midY)
        drawn.settle(0.6)
        let panel = try XCTUnwrap(panels(besides: drawn).first, "\(NSApp.windows.map(\.className))")
        // Each inline element is its own item of the panel's column, as upstream's flex column has it.
        XCTAssertEqual(try recognizedText(in: panel), ["Means", "short", "things"])
        drawn.key(53, characters: "\u{1b}", in: panel)
        drawn.settle(0.6)
        XCTAssert(panels(besides: drawn).isEmpty, "Escape closes the panel")
    }

    /// A slot is the runtime's union `string | Node[]`: a number is its text and a one-item list
    /// draws its component. A lone component (`Popover(Icon("info", "sm"), ...)`, which upstream's
    /// `renderSlot` draws) is a type mismatch, and its Popover draws nothing: the trigger is a
    /// required prop (README, Differences from upstream).
    func testANumberIsASlotAndALoneComponentIsATypeMismatch() throws {
        let drawn = Drawn("""
        root = Col([Popover([Icon("info", "sm")], "Details"), Popover(42, "The answer"), Popover(Icon("x", "sm"), "Dropped")], 0, "start")
        """, width: 300, height: 200)
        XCTAssertEqual(drawn.session.errors.map(\.description),
                       [#"type-mismatch: field "/trigger" expects string | array but got object"#])
        XCTAssertEqual(drawn.mounted["Popover"], 2)
        XCTAssertEqual(drawn.mounted["Icon"], 1)
        XCTAssertEqual(try drawn.visibleText().filter { $0.contains("42") }, ["42"])
    }

    func testPanelDrawsItsComponentsAndTheTriggerItsChildren() throws {
        _ = NSApplication.shared
        let drawn = Drawn("""
        root = Col([Popover([Box(["Open"], "row")], [Card(["Inside a card"])])], 0, "start")
        """, width: 300, height: 200)
        XCTAssertEqual(try drawn.visibleText(), ["Open"])
        XCTAssertNil(drawn.mounted["Card"], "the content mounts only while the panel is open")
        let trigger = try drawn.frame(0)
        drawn.click(trigger.midX, trigger.midY)
        drawn.settle(0.6)
        let panel = try XCTUnwrap(panels(besides: drawn).first)
        XCTAssertEqual(drawn.mounted["Card"], 1)
        XCTAssertEqual(try recognizedText(in: panel), ["Inside a card"])
        // A second press on the trigger closes it.
        drawn.click(trigger.midX, trigger.midY)
        drawn.settle(0.6)
        XCTAssert(panels(besides: drawn).isEmpty)
    }

    func testAControlInTheTriggerDrawsWhatItSaysInstead() throws {
        // A Carousel or Popover has no label: upstream's plainTrigger draws nothing for it.
        let drawn = Drawn("""
        root = Col([Popover(["Info", Carousel(["Item"])], "Details")], 0, "start")
        """, width: 300, height: 200)
        XCTAssertNil(drawn.mounted["Carousel"])
        XCTAssertEqual(try drawn.visibleText(), ["Info"])
    }

    func testTheTriggersLinksAreTextAndItsFormattingIsKept() {
        let items = PopoverSlot.inline("See [docs](https://example.com) and **bold**", allowsLinks: false)
        XCTAssertEqual(items.map { String($0.characters) }, ["See ", "docs", " and ", "bold"])
        XCTAssert(items.allSatisfy { $0.runs.allSatisfy { $0.link == nil } })
        let content = PopoverSlot.inline("See [docs](https://example.com) or [here](/relative)", allowsLinks: true)
        XCTAssertEqual(content.map { String($0.characters) }, ["See ", "docs", " or here"])
        XCTAssertEqual(content[1].runs.first?.link, URL(string: "https://example.com"))
    }
}
#endif
