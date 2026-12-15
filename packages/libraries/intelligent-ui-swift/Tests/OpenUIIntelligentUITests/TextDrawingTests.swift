// Title, Text, Caption, Label, Badge, Link, List, ListItem and Quote drawn
// from OpenUI Lang programs, and the inline language and URL rules they
// share. The expected metrics are upstream's CSS line boxes.
#if os(macOS)
import OpenUI
import SwiftUI
import XCTest
@_spi(OpenUIIntelligentUIParts) @testable import OpenUIIntelligentUI

@MainActor
final class TextDrawingTests: XCTestCase {
    // MARK: The inline language and URLs

    func testInlineFormattingPreservesLiteralCodeAndFormatsLinkLabels() throws {
        let value = InlineText.parse("A __bold *both*__ ~~gone~~ `*code*` [**site**](https://example.org) [local](/no) <b>x</b>")
        XCTAssertEqual(String(value.characters), "A bold both gone *code* site local <b>x</b>")
        func intent(_ word: String) throws -> InlinePresentationIntent {
            let range = try XCTUnwrap(value.range(of: word))
            return value[range].inlinePresentationIntent ?? []
        }
        XCTAssertEqual(try intent("bold"), .stronglyEmphasized)
        XCTAssertEqual(try intent("both"), [.stronglyEmphasized, .emphasized])
        XCTAssertEqual(try intent("gone"), .strikethrough)
        XCTAssertEqual(try intent("*code*"), .code)
        XCTAssertEqual(try intent("site"), .stronglyEmphasized)
        XCTAssertEqual(value.runs.compactMap(\.link).map(\.absoluteString), ["https://example.org"])
    }

    func testWhitespaceCollapsesAcrossFormattingWithoutChangingTokenBoundaries() {
        let words = InlineText.parse("  first   **two **\t words \r\n   *third\nline*  ")
        XCTAssertEqual(String(InlineText.whitespace(words, preserveLines: true).characters), "first two words\n*third\nline*")
        XCTAssertEqual(String(InlineText.whitespace(words, preserveLines: false).characters), "first two words *third line*")
    }

    func testOnlyAbsoluteWebDestinationsBecomeLinks() {
        for value in ["/here", "//example.com", "javascript:alert(1)", "file:///tmp/f", "mailto:x@y.com",
                      "https://", "https://bad host", "http://example.org:99999", "http://%2Fexample.org",
                      "https://[abc]", "http://1.2.3.999", "http://ex%3Aample.org", "http://ex%00ample.org", "https://a.09"] {
            XCTAssertNil(webURL(value), value)
        }
        XCTAssertEqual(webURL("  HTTPS://example.org/a?b=2#c  ")?.host, "example.org")
        XCTAssertEqual(webURL("https:example.org/page")?.absoluteString, "https://example.org/page")
        XCTAssertEqual(webURL(#"https:\example.org\page"#)?.absoluteString, "https://example.org/page")
        XCTAssertEqual(webURL("http://127.1/")?.host, "127.0.0.1")
        XCTAssertEqual(webURL("http://[::1]:8080/")?.port, 8080)
    }

    // MARK: Type

    func testTitleTextCaptionAndLabelUseTheirLineMetrics() throws {
        let source = """
        root = Col([Title("A","sm"), Title("A"), Title("A","lg"), Title("A","xl"), Title("A","2xl"), Title("A","3xl"), Text("A","xs"), Text("A","sm"), Text("A","md"), Text("A","lg"), Caption("A"), Label("A")], 0)
        """
        for width: CGFloat in [640, 641] {
            let drawn = Drawn(source, width: width, height: 420)
            XCTAssertEqual(drawn.mounted, ["Col": 1, "Title": 6, "Text": 4, "Caption": 1, "Label": 1])
            let small = width == 640
            let heights: [CGFloat] = [22.5, 23.8, small ? 24.7 : 27.3, 30, small ? 32.2 : 36.8,
                                      small ? 37.4 : 44, 19.2, 21.7, 25.6, 27.9, 19.2, 24]
            for (i, height) in heights.enumerated() {
                XCTAssertEqual(try drawn.frame(i).height, height, accuracy: 1, "\(width) child \(i)")
            }
        }
    }

    func testParagraphsPreserveNewlinesAndClampRoundedMaxLines() throws {
        let drawn = Drawn(#"""
        root = Col([Text("a\nb\nc", "md"), Text("a\nb\nc", "md", null, null, false, false, false, 1.5)], 0)
        """#, height: 200)
        XCTAssertEqual(try drawn.frame(0).height, 3 * 25.6, accuracy: 1.5)
        XCTAssertEqual(try drawn.frame(1).height, 2 * 25.6, accuracy: 1.5)
    }

    func testTextReadsItsFormattingAndColour() throws {
        let drawn = Drawn(#"""
        root = Col([Title("Big **news**", "lg"), Text("Plain *words* and `code`", "md", "#ff0000"), Caption("Quiet"), Label("Name")], 0)
        """#, height: 200)
        XCTAssertEqual(try drawn.visibleText(), ["Big news", "Plain words and code", "Quiet", "Name"])
        // The red text: find a pixel in its line that is mostly red.
        let line = try drawn.frame(1)
        let rep = try drawn.bitmap()
        let scale = CGFloat(rep.pixelsWide) / drawn.window.frame.width
        let red = (Int(line.minY * scale)..<Int(line.maxY * scale)).contains { y in
            (0..<Int(line.width * scale)).contains { x in
                guard let c = rep.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { return false }
                return c.redComponent > 0.8 && c.greenComponent < 0.3 && c.blueComponent < 0.3
            }
        }
        XCTAssert(red, "Text draws in its colour")
    }

    // MARK: Inline components

    func testBadgesQuotesAndInlineComponentsDrawInOrder() throws {
        let source = #"""
        root = Col([Text(["In ", Badge("Season", "success", "clock"), " near ", Badge("Town")]), Quote("A short quote", "Source")], 0)
        """#
        let wide = Drawn(source, width: 280, height: 200)
        XCTAssertEqual(wide.mounted["Badge"], 2)
        let first = try wide.frame(0, 0)
        let second = try wide.frame(0, 1)
        XCTAssertEqual(first.height, 26)
        XCTAssert(first.minX > 10 && second.minX > first.maxX + 15, "\(first) \(second)")
        XCTAssertEqual(first.midY, second.midY, accuracy: 0.5)
        let narrow = Drawn(source, width: 110, height: 200)
        XCTAssertGreaterThanOrEqual(try narrow.frame(0, 1).minY, try narrow.frame(0, 0).maxY - 0.5, "the second Badge wraps")
        let quote = try wide.frame(1)
        XCTAssertGreaterThan(quote.height, 70)
        let theme = IntelligentTheme.light
        XCTAssert(try wide.pixel(quote.minX + 1, quote.midY).isClose(to: swatch(theme.ink, over: .white), within: 8))
        XCTAssert(try wide.pixel(quote.minX + 8, quote.maxY - 3).isClose(to: swatch(theme.surface, over: .white), within: 3))
        let words = try wide.visibleText().joined(separator: " ")
        // Vision can merge short selectable fragments with the adjacent icon.
        let intro = try wide.textFrame("In")
        XCTAssertLessThan(intro.minX, first.minX)
        XCTAssertTrue(try wide.hasInk(intro))
        for word in ["Season", "near", "Town", "A short quote", "Source"] { XCTAssert(words.contains(word), words) }
    }

    func testAnInlineIconTakesTheParagraphsColour() throws {
        let drawn = Drawn(#"""
        root = Col([Text(["Before ", Icon("minus", "xl"), " after"], "md", "#008000")], 0, "start")
        """#, width: 240, height: 80)
        let icon = try drawn.frame(0, 0)
        XCTAssertEqual(icon.size, CGSize(width: 32, height: 32))
        let paint = try drawn.pixel(icon.midX, icon.midY)
        XCTAssert(paint.isClose(to: try swatch(.hex(0x008000), over: .white), within: 16), "\(paint)")
    }

    func testBadgeTonesAndLeadingGlyphUseTheirThemeAndPillMetrics() throws {
        let source = #"""
        root = Col([Badge("Tag"), Badge("Tag","info","clock"), Badge("Tag","success"), Badge("Tag","warning"), Badge("Tag","danger"), Badge("Tag","purple"), Badge("Tag","pink"), Badge("Tag","neutral","unrecognised-name")], 0, "start")
        """#
        for scheme in [ColorScheme.light, .dark] {
            let drawn = Drawn(source, height: 240, colorScheme: scheme)
            let theme = scheme == .light ? IntelligentTheme.light : .dark
            let background: SwiftUI.Color = scheme == .light ? .white : .black
            let fills = [theme.badgeNeutralSoft, theme.infoSoft, theme.badgeSuccessSoft, theme.badgeWarningSoft,
                         theme.badgeDangerSoft, theme.badgePurpleSoft, theme.badgePinkSoft]
            for (i, fill) in fills.enumerated() {
                let frame = try drawn.frame(i)
                XCTAssertEqual(frame.height, 26, "\(scheme) \(i)")
                XCTAssert(try drawn.pixel(frame.maxX - 4, frame.midY).isClose(to: swatch(fill, over: background), within: 4),
                          "\(scheme) \(i)")
            }
            let bare = try drawn.frame(0)
            for i in [1, 7] { XCTAssertEqual(try drawn.frame(i).width, bare.width + 17, accuracy: 0.5, "a glyph adds 14 + 5 - 2") }
        }
    }

    func testBadgeKeepsItsOwnWidthInARowAndStaysWithinTheContainer() throws {
        let drawn = Drawn(#"""
        root = Col([Badge("Tag"), Row([Text("a long paragraph to wrap beside the tag"), Badge("Tag")],1), Row([Badge("more words than the entire container can fit")])], 0, "start")
        """#, width: 110, height: 260)
        let natural = try drawn.frame(0)
        XCTAssertEqual(try drawn.frame(1, 1).size, natural.size)
        let wide = try drawn.frame(2, 0)
        XCTAssertLessThanOrEqual(wide.width, 110)
        XCTAssertEqual(wide.height, 26)
    }

    // MARK: Links

    // Synthesized clicks do not reach SwiftUI's link handling in a test
    // window, so these read the links the native text views carry.
    func testStandaloneAndInlineLinksCarryOnlyTheirWebURL() throws {
        let drawn = Drawn(#"""
        root = Col([Link("Docs", "https://example.org/docs"), Link("", "https://example.com/x"), Link("Nowhere", "/relative"), Text("See [the site](https://example.net) or [here](/no)."), Caption("[local](javascript:no)")], 0, "start")
        """#, width: 300, height: 200)
        XCTAssertEqual(drawn.mounted["Link"], 3)
        XCTAssertEqual(try drawn.links(in: "Docs"), [URL(string: "https://example.org/docs")!])
        XCTAssertEqual(try drawn.links(in: "example.com"), [URL(string: "https://example.com/x")!],
                       "an empty label shows the host")
        XCTAssert(try drawn.accessibleText("Docs").string.hasSuffix(" ↗"), "a northeast arrow follows a web link")
        XCTAssertEqual(try drawn.links(in: "Nowhere"), [], "a relative URL is only text")
        XCTAssertEqual(try drawn.accessibleText("Nowhere").string, "Nowhere")
        XCTAssertEqual(Set(try drawn.links(in: "See the site")), [URL(string: "https://example.net")!])
        XCTAssertEqual(try drawn.links(in: "local"), [])
    }

    func testAnInlineLinkTakesTheParagraphsType() throws {
        let drawn = Drawn(#"""
        root = Col([Text(["Read ", Link("more", "https://example.org"), " now"], "lg", "#008000")], 0, "start")
        """#, width: 300, height: 100)
        let link = try drawn.accessibleText("more")
        let font = try XCTUnwrap(link.attribute(.font, at: 0, effectiveRange: nil) as? NSFont)
        XCTAssertEqual(font.pointSize, 18, "the paragraph's lg size")
        let color = try XCTUnwrap((link.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor)?.usingColorSpace(.sRGB))
        XCTAssertEqual(color.greenComponent, 128.0 / 255, accuracy: 0.03, "the paragraph's ink")
    }

    // MARK: Lists

    // A List draws its ListItems from its `items` union. The runtime draws a
    // typed component a parent draws as the element's own node, so each
    // ListItem mounts under its List; these tests read the rows' text boxes
    // and the children's frames.

    func testListsAllocateMarkerLanesAndKeepChildren() throws {
        let item = #"ListItem("Start","detail",null,[Divider()])"#
        for (list, x): (String, CGFloat) in [("List([a, b])", 22), (#"List([a, b], "number")"#, 36),
                                             (#"List([a, b], "none")"#, 0), (#"List([c, b], "bullet", true)"#, 84)] {
            let drawn = Drawn("""
            root = Col([\(list)], 0)
            a = \(item)
            b = ListItem("End")
            c = ListItem("Morning",null,"08:30",[Divider()])
            """, height: 300)
            XCTAssertEqual(drawn.mounted["List"], 1)
            XCTAssertEqual(drawn.mounted["ListItem"], 2, "each item is its own node")
            XCTAssertEqual(drawn.mounted["Divider"], 1)
            let child = try drawn.frame(0, 0, 0)
            XCTAssertEqual(child.minX, x, list)
            let title = x == 84 ? "Morning" : "Start"
            XCTAssert(try drawn.word(title, startsAt: x), list)
            XCTAssertGreaterThan(child.minY, try drawn.textBox(title).maxY, list)
            XCTAssert(try drawn.word("End", startsAt: x), list)
            XCTAssertGreaterThanOrEqual(try drawn.textBox("End").minY, child.maxY + (x == 84 ? 18 : 10) - 1, list)
        }
        let alone = Drawn(#"root = Col([ListItem("Alone","detail","A",[Divider()])], 0)"#, height: 200)
        XCTAssertEqual(alone.mounted["ListItem"], 1, "a ListItem on its own is a node")
        XCTAssertEqual(try alone.frame(0, 0).minX, 0)
    }

    func testMarkerNoneUsesTheSharedColumnsForVisibleAndHiddenCustomMarkers() throws {
        let drawn = Drawn(#"""
        root = Col([List([ListItem("fruit",null,"🍎")],"none"), List([ListItem("first",null,"A"),ListItem("plain")],"none")],0)
        """#)
        XCTAssertGreaterThan(try drawn.textFrame("fruit").minY, 10, "the marker stacks above the body")
        XCTAssert(try drawn.word("first", startsAt: 36))
        XCTAssertLessThan(try drawn.textFrame("plain").minX, 4, "a hidden marker leaves the body first")
    }

    func testStringItemsAndNumbersDraw() throws {
        let drawn = Drawn(#"""
        root = Col([List(["Apples", "**Pears**"], "number")], 0)
        """#, width: 300, height: 120)
        // Check each selectable fragment and its pixels. OCR can join a numeral to its row.
        for (number, label) in [("1", "Apples"), ("2", "Pears")] {
            let marker = try drawn.textFrame(number)
            let body = try drawn.textFrame(label)
            XCTAssertLessThan(marker.midX, body.minX)
            XCTAssertTrue(try drawn.hasInk(marker))
            XCTAssertTrue(try drawn.hasInk(body))
        }
    }

    func testTimelinePaintsTheConnectorOnlyBetweenRows() throws {
        let drawn = Drawn(#"""
        root = Col([List([ListItem("Start","detail","A"), ListItem("End",null,"B")], "bullet", true)], 0)
        """#, height: 320)
        let end = try drawn.textBox("End")
        XCTAssertLessThan(try drawn.pixel(12, end.minY - 8).r, 250, "the connector between the rows")
        XCTAssertEqual(try drawn.pixel(16, end.minY - 8), Pixel(r: 255, g: 255, b: 255, a: 255))
        XCTAssertEqual(try drawn.pixel(12, end.maxY + 12), Pixel(r: 255, g: 255, b: 255, a: 255), "none after the last row")
    }

    func testListItemFlowsInlineChildrenBeforeABlock() throws {
        let drawn = Drawn(#"""
        root = Col([ListItem("Title", null, null, [Badge("One"), Badge("Two"), Divider()])], 0)
        """#, width: 300, height: 200)
        let one = try drawn.frame(0, 0)
        let two = try drawn.frame(0, 1)
        let rule = try drawn.frame(0, 2)
        XCTAssertEqual(one.minY, two.minY, accuracy: 0.5, "inline children share a line")
        XCTAssertGreaterThan(two.minX, one.maxX - 0.5)
        XCTAssertGreaterThanOrEqual(rule.minY, one.maxY - 0.5, "a block takes its own line")
        XCTAssertEqual(rule.width, 300)
    }

    // MARK: Cards and Popovers read the text components

    func testCardOpensWithASmallTitleAndKeepsBodyText() throws {
        let drawn = Drawn(#"""
        root = Col([Card([Title("Heading", "sm"), Text("Subtitle"), Text("Body", "lg"), Title("Large", "xl")])], 0)
        """#, width: 300, height: 300)
        XCTAssertEqual(try drawn.frame(0, 0).height, 20, accuracy: 1, "the opening Title takes 14/20")
        XCTAssertEqual(try drawn.frame(0, 1).height, 22, accuracy: 1, "a direct default Text keeps 15/22 as a subtitle")
        XCTAssertEqual(try drawn.frame(0, 2).height, 27.9, accuracy: 1, "an lg Text keeps its own type")
    }

    func testAPopoverTriggerShowsALinksText() throws {
        let drawn = Drawn(#"""
        root = Col([Popover(["See ", Link("the docs", "https://example.org")], "Details")], 0, "start")
        """#, width: 300, height: 120)
        XCTAssertNil(drawn.mounted["Link"], "the trigger is a button already: a Link shows its text")
        XCTAssertEqual(try drawn.visibleText(), ["See the docs"])
    }
}
#endif
