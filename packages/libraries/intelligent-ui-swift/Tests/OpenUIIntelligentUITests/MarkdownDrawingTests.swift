// Markdown drawn from OpenUI Lang programs, and its block parser. Ported from
// openui-rs's MarkdownDrawingTests (the block structure, the type of each
// block, rules, links, tables and code) adapted to the harness.
#if os(macOS)
import AppKit
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class MarkdownDrawingTests: XCTestCase {
    private static let document = """
        # Head one
        Paragraph **bold**, *italic*, ~~strike~~ and `inline`.
        - Bullet
          continued
        * Another
        + Last

        7) Ordered
        1. Next

        > Quoted
        > lines

        ```swift
            let value = 42
        ```

        | Name | Value |
        | ---: | :--- |
        | Answer | 42 |

        _ _ _
        ## Head two
        ### Head three
        #### Head four
        """

    private func program(_ text: String) throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .withoutEscapingSlashes
        return "root = Col([Markdown(\(String(decoding: try encoder.encode(text), as: UTF8.self)))], 0)"
    }

    func testEveryMarkdownBlockUsesTheUpstreamStructure() {
        XCTAssertEqual(MarkdownBlock.parse(Self.document), [
            .heading(1, "Head one"),
            .paragraph("Paragraph **bold**, *italic*, ~~strike~~ and `inline`."),
            .list(start: nil, items: ["Bullet continued", "Another", "Last"]),
            .list(start: 7, items: ["Ordered", "Next"]),
            .quote("Quoted lines"),
            .code("    let value = 42"),
            .table(head: ["Name", "Value"], rows: [["Answer", "42"]]),
            .rule,
            .heading(2, "Head two"), .heading(3, "Head three"), .heading(4, "Head four"),
        ])
    }

    func testUpstreamBlockBoundariesPreserveStreamingAndRaggedInput() {
        let source = "intro\r\n---\r\n| A | B |\r\n| - | - |\r\n| only |\r\n\r\n"
            + "| A | B |\r\n| - | - |\r\n| only |\r\n| one | two | three |\r\n\r\n"
            + "> first\r  >> second\r\r~~~\r\r````js\rraw *text*\r"
        XCTAssertEqual(MarkdownBlock.parse(source), [
            .paragraph("intro --- | A | B | | - | - | | only |"),
            .table(head: ["A", "B"], rows: [["only"], ["one", "two", "three"]]),
            .quote("first > second"),
            .paragraph("~~~"),
            .code("raw *text*\n"),
        ])
    }

    func testContrivedInputsKeepTheBlockParserMoving() {
        XCTAssertEqual(MarkdownBlock.parse("# first\u{2028}second\n# Next"), [
            .paragraph("# first\u{2028}second"), .heading(1, "Next"),
        ])
        XCTAssertEqual(MarkdownBlock.parse("9007199254740992. Large\n1. Next"), [
            .list(start: 1, items: ["Large", "Next"]),
        ])
        let quotes = String(repeating: "> ", count: 20_000) + "end"
        XCTAssertEqual(MarkdownBlock.parse(quotes), [.quote(String(quotes.dropFirst(2)))])
        let list = (0..<128).map { String(repeating: "  ", count: $0) + "- item" }.joined(separator: "\n")
        let tail = Array(repeating: "- item", count: 126).joined(separator: " ")
        XCTAssertEqual(MarkdownBlock.parse(list), [.list(start: nil, items: ["item", "item " + tail])])
    }

    func testEveryMarkdownBlockDrawsWithItsTextAndType() throws {
        let drawn = Drawn(try program(Self.document), height: 900)
        XCTAssertEqual(drawn.mounted["Markdown"], 1)
        let expected: [(String, CGFloat)] = [
            ("Head one", 22), ("Head two", 19), ("Head three", 16), ("Head four", 16),
            ("Paragraph bold, italic, strike and inline.", 16),
            ("Bullet continued", 16), ("Another", 16), ("Last", 16), ("Ordered", 16), ("Next", 16),
            ("Quoted lines", 16), ("    let value = 42", 13), ("Name", 13), ("Value", 13), ("Answer", 14), ("42", 14),
        ]
        for (label, size) in expected {
            let value = try drawn.accessibleText(label)
            let font = try XCTUnwrap(value.attribute(.font, at: 0, effectiveRange: nil) as? NSFont, label)
            XCTAssertEqual(font.pointSize, size, label)
        }
        let paragraph = try drawn.accessibleText("Paragraph bold, italic, strike and inline.")
        let plain = paragraph.string as NSString
        func font(_ word: String) throws -> NSFont {
            try XCTUnwrap(paragraph.attribute(.font, at: plain.range(of: word).location, effectiveRange: nil) as? NSFont, word)
        }
        XCTAssertEqual((CTFontCopyVariation(try font("bold")) as? [UInt32: NSNumber])?[0x77676874]?.intValue, 640)
        XCTAssert(CTFontGetSymbolicTraits(try font("italic")).contains(.traitItalic))
        XCTAssertNotNil(paragraph.attribute(.strikethroughStyle, at: plain.range(of: "strike").location, effectiveRange: nil))
        XCTAssert(CTFontGetSymbolicTraits(try font("inline")).contains(.traitMonoSpace))
        let fenced = try drawn.accessibleText("    let value = 42")
        let mono = try XCTUnwrap(fenced.attribute(.font, at: 0, effectiveRange: nil) as? NSFont)
        XCTAssert(CTFontGetSymbolicTraits(mono).contains(.traitMonoSpace))
        for marker in ["•", "7.", "8."] { XCTAssertNoThrow(try drawn.textView(marker), marker) }
        // Blocks align to the start; a heading's text starts at the left edge in a left-to-right page.
        XCTAssertLessThan(try drawn.textFrame("Head one").minX, 1)
    }

    func testMalformedMarkdownDrawsLiteralText() throws {
        let drawn = Drawn(try program("##### Unsupported\n\n**unclosed [link](oops\n\n<img src=x> &amp;"))
        for text in ["##### Unsupported", "**unclosed [link](oops", "<img src=x> &amp;"] {
            XCTAssertEqual(try drawn.accessibleText(text).string, text)
        }
    }

    func testDeeplyNestedMarkdownDrawsTheRemainingText() throws {
        let drawn = Drawn(try program(String(repeating: "> ", count: 1_024) + "end\n\nAfter"))
        XCTAssertEqual(try drawn.accessibleText("After").string, "After")
    }

    func testMarkdownRulePaintsAcrossItsWidth() throws {
        let drawn = Drawn(try program("---"), width: 300, height: 100)
        let frame = try drawn.frame(0)
        XCTAssertEqual(frame.height, 41)
        let border = try swatch(IntelligentTheme.light.border, over: .white)
        for x in [frame.minX + frame.width / 4, frame.maxX - frame.width / 4] {
            XCTAssert(try drawn.pixel(x, frame.minY + 20.5).isClose(to: border, within: 3))
            XCTAssertEqual(try drawn.pixel(x, frame.minY + 17), Pixel(r: 255, g: 255, b: 255, a: 255))
        }
    }

    func testMarkdownLinksAreOnlyAbsoluteWebURLs() throws {
        let drawn = Drawn(try program("[web](https://example.org/one)\n\n[relative](/no)\n\n[unsafe](javascript:no)"))
        XCTAssertEqual(try drawn.links(in: "web"), [URL(string: "https://example.org/one")!])
        XCTAssertEqual(try drawn.links(in: "relative"), [])
        XCTAssertEqual(try drawn.links(in: "unsafe"), [])
    }

    func testMarkdownTableAlignsTracksAndWrapsBodyCellsBeforeScrolling() throws {
        let words = "Several short words fit this column when given another line"
        let drawn = Drawn(try program("| Key | Value |\n| ---: | :---: |\n| First | \(words) |\n| Next | Short |"),
                          width: 240, height: 400)
        let key = try drawn.textFrame("Key")
        let value = try drawn.textFrame("Value")
        let wrapped = try drawn.textFrame(words)
        let short = try drawn.textFrame("Short")
        XCTAssertEqual(try drawn.textFrame("First").minX, key.minX, accuracy: 1)
        XCTAssertEqual(wrapped.minX, value.minX, accuracy: 1)
        XCTAssertEqual(short.minX, value.minX, accuracy: 1)
        XCTAssertGreaterThan(wrapped.height, 2 * short.height)
        XCTAssertEqual(value.minX - key.minX, 119, accuracy: 1, "two equal tracks inside the border")
        XCTAssertLessThanOrEqual(wrapped.maxX, 240)
    }

    func testMarkdownTableScrollsWhenItsHeadersAreWider() throws {
        let label = String(repeating: "wide", count: 24)
        let drawn = Drawn(try program("| \(label) | Right |\n| --- | --- |\n| First | Last |"), width: 140, height: 200)
        let header = try drawn.textFrame(label)
        XCTAssertGreaterThan(header.width, 140, "a header stays on one line")
        let text = try drawn.textView(label)
        let scroll = try XCTUnwrap(text.enclosingScrollView, "the table scrolls")
        let document = try XCTUnwrap(scroll.documentView)
        XCTAssertGreaterThan(document.bounds.width, scroll.contentSize.width + 100)
        XCTAssertEqual(try drawn.frame(0).width, 140, "the Markdown keeps its width")
    }

    func testMarkdownTableHeaderIsTheSurfaceAndRowsAreRuled() throws {
        let drawn = Drawn(try program("| Key | Value |\n| --- | --- |\n| First | Second |"), width: 300, height: 200)
        let theme = IntelligentTheme.light
        let key = try drawn.textFrame("Key")
        XCTAssert(try drawn.pixel(key.minX - 8, key.midY).isClose(to: swatch(theme.surface, over: .white), within: 3))
        let first = try drawn.textFrame("First")
        XCTAssertEqual(try drawn.pixel(first.minX - 8, first.midY), Pixel(r: 255, g: 255, b: 255, a: 255))
    }

    func testMarkdownCodeScrollsHorizontally() throws {
        let label = String(repeating: "wide", count: 30)
        let drawn = Drawn(try program("```\n\(label)\n```"), width: 140, height: 200)
        let text = try drawn.textView(label)
        let scroll = try XCTUnwrap(text.enclosingScrollView)
        XCTAssertGreaterThan(try XCTUnwrap(scroll.documentView).bounds.width, 140)
        XCTAssertEqual(try drawn.frame(0).width, 140)
    }
}
#endif
