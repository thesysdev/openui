// Code and Math drawn from OpenUI Lang programs in the SwiftUI source view:
// the copy feedback and its bytes, unwrapped rows in a
// horizontal scroll view, row metrics, the language label, preformatted
// whitespace, and Math's inline and block forms.
#if os(macOS)
import AppKit
import OpenUI
import SwiftUI
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class CodeDrawingTests: XCTestCase {
    /// The source viewport's document (the scroll view's content).
    private func document(_ drawn: Drawn) throws -> (scroll: NSScrollView, document: NSView) {
        let scroll = try XCTUnwrap(try drawn.scrollViews().first)
        return (scroll, try XCTUnwrap(scroll.documentView))
    }

    private func copyButton(_ drawn: Drawn) throws -> CGRect {
        let code = try drawn.frame(0)
        // The button sits at the header's trailing edge: 8 points in, 6 down.
        return CGRect(x: code.maxX - 60, y: code.minY + 7, width: 50, height: 20)
    }

    func testCodeCopySendsVerbatimTextAndResets() throws {
        let drawn = Drawn(#"root = Col([Code("  **literal**\r\n\tprint(\"héllo 🐦 é\")\r\n","Swift")],0)"#, width: 300, height: 200)
        XCTAssertEqual(drawn.mounted["Code"], 1)
        XCTAssertFalse(try drawn.visibleText().joined(separator: " ").contains("Copied"))
        let button = try copyButton(drawn)
        drawn.click(button.maxX - 10, button.midY)
        XCTAssertEqual(drawn.copied.map { Array($0.utf8) }, [Array("  **literal**\r\n\tprint(\"héllo 🐦 e\u{0301}\")\r\n".utf8)])
        let labels = try drawn.visibleText()
        XCTAssert(labels.joined(separator: " ").contains("Copied"), "\(labels)")
        drawn.settle(1.8)
        let reset = try drawn.visibleText().joined(separator: " ")
        XCTAssertFalse(reset.contains("Copied"), "the feedback resets after 1.5 s: \(reset)")
    }

    func testCodeCopyFailureSaysSo() throws {
        let drawn = Drawn(#"root = Col([Code("x")],0)"#, width: 300, height: 200)
        drawn.pasteboardWorks = false
        let button = try copyButton(drawn)
        drawn.click(button.maxX - 10, button.midY)
        XCTAssertEqual(drawn.copied, ["x"])
        let labels = try drawn.visibleText()
        XCTAssert(labels.joined(separator: " ").contains("Couldn't copy"), "\(labels)")
    }

    func testCodeLongLinesStayUnwrappedInAHorizontalViewport() throws {
        let short = Drawn(#"root = Col([Code("let name = a\n  return name")],0)"#, width: 180, height: 200)
        let longLine = "let name = " + String(repeating: "identifier + ", count: 20) + "end"
        let long = Drawn(#"root = Col([Code("\#(longLine)\n  return name")],0)"#, width: 180, height: 200)
        let (scroll, document) = try document(long)
        XCTAssertEqual(try long.frame(0).width, 180)
        XCTAssertEqual(scroll.contentView.bounds.width, 178, accuracy: 1)
        XCTAssertGreaterThan(document.bounds.width, scroll.contentView.bounds.width * 4)
        XCTAssertEqual(document.bounds.height, try self.document(short).document.bounds.height, accuracy: 1)
    }

    func testCodeBodyUsesItsLineHeightAndEmptyCodeOnlyNeedsPadding() throws {
        for (source, height) in [("", 28.0), (#"one\ntwo"#, 69.6), (#"x\n"#, 48.8), (#"\r"#, 28.0)] {
            let drawn = Drawn(#"root = Col([Code("\#(source)")],0)"#, width: 300, height: 200)
            XCTAssertEqual(try document(drawn).document.bounds.height, height, accuracy: 1, source)
        }
    }

    func testCodeUsesItsLanguageOrTheDefaultAndDrawsLiteralText() throws {
        let snippet = "  **literal**  <tag>"
        for (argument, expected) in [("", "code"), (",null", "code"), (",\"\"", "code"), (",\"Swift  6\"", "Swift 6")] {
            let drawn = Drawn(#"root = Col([Code("\#(snippet)"\#(argument))],0)"#, width: 300, height: 200)
            XCTAssertEqual(try drawn.accessibleText(expected).string, expected, argument)
            let text = try drawn.accessibleText(snippet)
            XCTAssertEqual(text.string, snippet)
            let font = try XCTUnwrap(text.attribute(.font, at: 0, effectiveRange: nil) as? NSFont)
            XCTAssertEqual(font.pointSize, 13)
            XCTAssert(CTFontGetSymbolicTraits(font).contains(.traitMonoSpace))
        }
    }

    func testCodeDrawsPreformattedWhitespaceAndCopiesOriginalBytes() throws {
        let cases: [(String, String, String)] = [
            (#"x\r\ny\rz\nw"#, "x\nyz\nw", "x\r\ny\rz\nw"),
            (#"x\ty"#, "x       y", "x\ty"),
            (#"ab\tc\td"#, "ab      c       d", "ab\tc\td"),
        ]
        for (input, shown, original) in cases {
            let drawn = Drawn(#"root = Col([Code("\#(input)")],0)"#, width: 300, height: 200)
            XCTAssertEqual(try drawn.accessibleText(String(shown.prefix(1))).string, shown, input)
            let button = try copyButton(drawn)
            drawn.click(button.maxX - 10, button.midY)
            XCTAssertEqual(drawn.copied, [original], input)
        }
        XCTAssertEqual(CodeBody.display(String(repeating: "\t", count: 20) + "X"), String(repeating: " ", count: 160) + "X")
    }

    func testCodeUsesTheSameAdvanceForWideAndNarrowCharacters() throws {
        let widths = try ["W", "i"].map { glyph in
            let drawn = Drawn(#"root = Col([Code("\#(String(repeating: glyph, count: 80))")],0)"#, width: 150, height: 200)
            return try document(drawn).document.bounds.width
        }
        XCTAssertEqual(widths[0], widths[1], accuracy: 1)
    }

    // MARK: Math

    func testMathShowsItsSourceInlineWithProse() throws {
        let drawn = Drawn(#"""
        root = Col([Text(["Energy ", Math("E = mc^2", true), " holds"], "md", "#008000")], 0, "start")
        """#, width: 300, height: 100)
        XCTAssertEqual(drawn.mounted["Math"], 1)
        let math = try drawn.accessibleText("E = mc^2")
        XCTAssertEqual(math.string, "E = mc^2")
        let font = try XCTUnwrap(math.attribute(.font, at: 0, effectiveRange: nil) as? NSFont)
        XCTAssertEqual(font.pointSize, 16 * 1.12, accuracy: 0.01)
        XCTAssert(CTFontGetSymbolicTraits(font).contains(.traitMonoSpace))
        let color = try XCTUnwrap((math.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor)?.usingColorSpace(.sRGB))
        XCTAssertEqual(color.greenComponent, 128.0 / 255, accuracy: 0.03, "the paragraph's ink")
        let energy = try drawn.textFrame("Energy")
        let formula = try drawn.frame(0, 0)
        // The selection field rounds both edges out to whole display pixels.
        let tolerance = 2 / drawn.window.backingScaleFactor
        XCTAssertGreaterThan(formula.minX, energy.maxX - tolerance, "on the paragraph's line")
        XCTAssertLessThan(abs(formula.midY - energy.midY), 4)
    }

    /// The words before a component start the line even when the words after it are longer.
    func testWordsAroundAnInlineComponentKeepTheirPlaces() throws {
        let drawn = Drawn(#"""
        root = Col([Text(["Walking time is roughly ", Math("t = d / v", true), ", so a 2 km stroll at 4 km/h takes half an hour."])], 0, "start")
        """#, width: 900, height: 100)
        drawn.settle()
        let walking = try drawn.textBox("Walking")
        XCTAssertLessThan(walking.minX, 4, "the first words start the line")
        let formula = try drawn.frame(0, 0)
        XCTAssertLessThan(try drawn.textBox("roughly").maxX, formula.minX + 1, "and end before the formula")
    }

    func testMathBlockCentersSourceThatFitsWithVerticalPadding() throws {
        let drawn = Drawn(#"root = Col([Math("x + y")], 0)"#, width: 300, height: 100)
        let block = try drawn.frame(0)
        let text = try drawn.textFrame("x + y")
        XCTAssertEqual(block.width, 300)
        XCTAssertEqual(text.midX, 150, accuracy: 1, "centred")
        XCTAssertEqual(text.minY - block.minY, 4, accuracy: 1.5)
        XCTAssertEqual(block.maxY - text.maxY, 4, accuracy: 1.5)
        let font = try XCTUnwrap(try drawn.accessibleText("x + y").attribute(.font, at: 0, effectiveRange: nil) as? NSFont)
        XCTAssertEqual(font.pointSize, 16 * 1.12, accuracy: 0.01)
    }

    func testMathBlockScrollsWiderSource() throws {
        let tex = String(repeating: "x+y=z+", count: 40)
        let drawn = Drawn(#"root = Col([Math("\#(tex)", false)], 0)"#, width: 200, height: 100)
        let (scroll, document) = try document(drawn)
        XCTAssertGreaterThan(document.bounds.width, scroll.contentView.bounds.width * 2)
        XCTAssertEqual(try drawn.frame(0).width, 200)
        XCTAssertEqual(try drawn.accessibleText("x+y").string, tex, "no byte of the source is dropped")
    }

    func testEmptyMathDrawsNoGlyphsAndKeepsItsPadding() throws {
        let drawn = Drawn(#"root = Col([Math("")], 0)"#, width: 200, height: 100)
        XCTAssertEqual(try drawn.frame(0).height, 8, accuracy: 0.5)
        XCTAssertThrowsError(try drawn.textView("x"))
    }
}
#endif
