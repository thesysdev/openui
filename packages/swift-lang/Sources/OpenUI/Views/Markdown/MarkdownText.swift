// react-ui TextContentWrapper / MarkDownRenderer (react-markdown + remark-gfm + remark-breaks), the
// subset chat replies use; colours from the theme, and links outside http and https drawn as
// plain text.
import Foundation
import SwiftUI

/// Markdown as react-ui's TextContent draws it: paragraphs, `#` headings, `-`/`*`/`+` and
/// numbered lists, with bold, italic, inline code and links inside each block. The markers are
/// never drawn. Any prefix of a document is valid input (an unclosed `**` stays literal).
/// Whitespace shows as HTML does: runs of spaces and tabs are one space, and a newline inside a
/// paragraph is a line break only with `lineBreaks` (TextContent), otherwise a space.
public struct OpenUIMarkdownText: View {
    let text: String
    let size: CGFloat
    var heavy = false
    var lineBreaks = false
    @Environment(\.openUIColors) private var colors

    /// - `size`: the body size in points (scaled for Dynamic Type); `heavy`: semibold body;
    ///   `lineBreaks`: a newline inside a paragraph is a line break (react-ui TextContent).
    public init(_ text: String, size: CGFloat, heavy: Bool = false, lineBreaks: Bool = false) {
        self.text = text; self.size = size; self.heavy = heavy; self.lineBreaks = lineBreaks
    }

    public var body: some View {
        if MarkdownBlock.isPlain(text) {
            style(Text(verbatim: text.collapsingWhitespace), text)
        } else {
            let blocks = MarkdownBlock.parse(text, lineBreaks: lineBreaks)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(blocks.indices, id: \.self) { i in
                    block(blocks[i])
                        .padding(.top, i == 0 ? 0 : MarkdownBlock.spacing(after: blocks[i - 1], before: blocks[i]))
                }
            }
        }
    }

    @ViewBuilder
    private func block(_ block: MarkdownBlock) -> some View {
        switch block {
        case .paragraph(let content):
            line(content)
        case .heading(let content):
            Text(inline(content)).font(OpenUIMetrics.headingSmall).foregroundStyle(colors.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .openUIWordMinWidth(content, size: 16, heavy: true)
        case .item(let marker, let content, let depth):
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(marker).font(OpenUIMetrics.body(size)).foregroundStyle(colors.textSecondary)
                line(content)
            }
            .padding(.leading, 6 + 20 * CGFloat(depth))
        }
    }

    private func line(_ content: String) -> some View {
        style(Text(inline(content)), content)
    }

    /// `raw` is the text's source, for its min-content width.
    private func style(_ text: Text, _ raw: String) -> some View {
        text
            .font(OpenUIMetrics.body(size, heavy: heavy))
            .foregroundStyle(colors.textPrimary)
            .fixedSize(horizontal: false, vertical: true)
            // A bold word must not break either.
            .openUIWordMinWidth(raw, size: size, heavy: heavy || raw.contains("**") || raw.contains("__"))
    }

    private func inline(_ content: String) -> AttributedString {
        let options = AttributedString.MarkdownParsingOptions(
            interpretedSyntax: .inlineOnlyPreservingWhitespace, failurePolicy: .returnPartiallyParsedIfPossible)
        var text = (try? AttributedString(markdown: content, options: options)) ?? AttributedString(content)
        // Only http and https links stay links (a tap becomes an open-URL event); others are text.
        for run in text.runs {
            guard let url = run.link else { continue }
            let scheme = url.scheme?.lowercased()
            if scheme == "http" || scheme == "https" {
                // On the tint path SwiftUI draws links in the tint.
                if !colors.accentIsTint { text[run.range].foregroundColor = colors.accent }
            } else {
                text[run.range].link = nil
            }
        }
        return text
    }
}

/// One block of a markdown document.
enum MarkdownBlock {
    case paragraph(String)
    case heading(String)
    /// A list item: its marker (a bullet or `3.`), its text and its nesting depth.
    case item(marker: String, text: String, depth: Int)

    /// Text with no markdown syntax at all (and no URL to link) is drawn as one plain string.
    static func isPlain(_ text: String) -> Bool {
        !text.contains { "*_`[#~\n".contains($0) } && !text.contains("://") && item(text) == nil
    }

    static func parse(_ text: String, lineBreaks: Bool) -> [MarkdownBlock] {
        var blocks: [MarkdownBlock] = []
        var paragraph: [String] = []
        func endParagraph() {
            if !paragraph.isEmpty { blocks.append(.paragraph(paragraph.joined(separator: lineBreaks ? "\n" : " "))) }
            paragraph = []
        }
        for raw in text.split(separator: "\n", omittingEmptySubsequences: false) {
            let line = String(raw)
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.isEmpty {
                endParagraph()
            } else if let heading = heading(trimmed) {
                endParagraph()
                blocks.append(.heading(heading))
            } else if let item = item(line) {
                endParagraph()
                blocks.append(item)
            } else {
                paragraph.append(trimmed.collapsingWhitespace)
            }
        }
        endParagraph()
        return blocks
    }

    /// Vertical space between two blocks (textContentWrapper.scss margins).
    static func spacing(after previous: MarkdownBlock, before next: MarkdownBlock) -> CGFloat {
        switch (previous, next) {
        case (.paragraph, .paragraph): return 18
        case (.item, .paragraph): return 18
        default: return 8
        }
    }

    private static func heading(_ line: String) -> String? {
        let hashes = line.prefix { $0 == "#" }.count
        guard (1...6).contains(hashes) else { return nil }
        let rest = line.dropFirst(hashes)
        guard rest.isEmpty || rest.first == " " else { return nil }
        return rest.collapsingWhitespace
    }

    private static func item(_ line: String) -> MarkdownBlock? {
        let indent = line.prefix { $0 == " " }.count
        let body = line.dropFirst(indent)
        let depth = min(indent / 2, 6) // untrusted indentation: at most 6 levels
        if let first = body.first, "-*+".contains(first), body.dropFirst().first == " " {
            return .item(marker: "\u{2022}", text: String(body.dropFirst(2)).collapsingWhitespace, depth: depth)
        }
        let digits = body.prefix { $0.isASCII && $0.isNumber }
        guard !digits.isEmpty, digits.count <= 9 else { return nil }
        let after = body.dropFirst(digits.count)
        guard let mark = after.first, mark == "." || mark == ")", after.dropFirst().first == " " else { return nil }
        return .item(marker: digits + ".", text: String(after.dropFirst(2)).collapsingWhitespace, depth: depth)
    }
}
