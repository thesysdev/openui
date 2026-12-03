// A streamed Markdown text is read block by block as it grows (MarkdownParser keeps the blocks
// before the end). Whatever the chunks, the blocks must equal a fresh reading of the same text:
// a lone "-" after a list is a paragraph until its text arrives and makes it the list's next
// item, and a parser that kept the list drew two lists with a block's gap between them.
import XCTest
@testable import OpenUIIntelligentUI

@MainActor
final class MarkdownStreamTests: XCTestCase {
    static let texts = [
        "# Basics\n\nA starter is **flour and water**.\n\n## You need\n\n- 100 g starter\n- 500 g flour\n- 350 g water\n\n1. Mix and rest\n2. Bake at 230\n\n> A quote\nover two lines\n\n---\n\nEnd.",
        "Intro\n- one\n- two\n\n- three\n\n1. first\n2. second\n3. third\ntail\n\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\n```swift\nlet a = 1\n\n- not a list\n```\n\nTitle\n=====\n\nSub\n---\n\n* star\n* list\n+ plus",
        "Line one\r\nLine two\r\n\r\n- a\r\n- b\r\n\r\n## Head\r\ntext",
    ]

    func fresh(_ text: String) -> [MarkdownBlock] {
        MarkdownBlock.parseLocated(MarkdownBlock.normalize(text)).map(\.block)
    }

    /// Every prefix, one character at a time.
    func testEveryPrefixReadsAsAFreshText() {
        for text in Self.texts + [PerformanceTests.markdownText(6)] {
            let parser = MarkdownParser()
            let characters = Array(text)
            for end in 0...characters.count {
                let prefix = String(characters[..<end])
                XCTAssertEqual(parser.blocks(of: prefix).map(\.block), fresh(prefix), String(prefix.suffix(30)).debugDescription)
            }
        }
    }

    /// Chunks of every size from 2 to 40 characters.
    func testAnyChunkSizeReadsAsAFreshText() {
        for text in Self.texts {
            let characters = Array(text)
            for size in 2...40 {
                let parser = MarkdownParser()
                var end = 0
                while end < characters.count {
                    end = min(characters.count, end + size)
                    let prefix = String(characters[..<end])
                    XCTAssertEqual(parser.blocks(of: prefix).map(\.block), fresh(prefix), "size \(size), " + String(prefix.suffix(30)).debugDescription)
                }
            }
        }
    }

    /// A chunk that only extends the last block leaves every other block's version alone, so
    /// only the last block is drawn again.
    func testAGrowingParagraphKeepsTheOtherBlocksVersions() {
        let parser = MarkdownParser()
        let before = parser.blocks(of: "# Title\n\nFirst paragraph.\n\n- a\n- b\n\nLast para")
        let after = parser.blocks(of: "# Title\n\nFirst paragraph.\n\n- a\n- b\n\nLast paragraph grows")
        XCTAssertEqual(before.count, 4)
        XCTAssertEqual(after.count, 4)
        XCTAssertEqual(after.dropLast().map(\.version), before.dropLast().map(\.version))
        XCTAssertNotEqual(after[3].version, before[3].version)
    }
}
