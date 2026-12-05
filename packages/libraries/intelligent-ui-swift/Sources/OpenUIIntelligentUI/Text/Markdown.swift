// Markdown: upstream's lib/Markdown over components/Markdown. The flat
// blocks of MarkdownBlock.swift, each in upstream's type and with the gap its
// neighbour picks (a ChatGPT-like rhythm: paragraphs 16/1.65, 12 between
// blocks, more air above a heading than below it). Blocks align to the
// start (aa3f9feea: logical start, never a hard-coded left).
import OpenUI
import SwiftUI

/// Prose with headings, lists, quotes, code and tables.
@OpenUIName("Markdown")
@OpenUIComponent
struct OIUMarkdown: View {
    var text: String
    @State private var parser = MarkdownParser()

    var body: some View {
        // A streamed answer only grows at its end: the parser re-reads the last two blocks and keeps
        // the others with their versions, and each block is an equatable view compared by its
        // version, so a chunk redraws the one block that changed.
        let blocks = parser.blocks(of: text)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(blocks.indices, id: \.self) { index in
                MarkdownBlockView(parsed: blocks[index], gap: blocks[index].block.gap(after: index > 0 ? blocks[index - 1].block : nil))
                    .equatable()
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .clipContainer()
    }
}

/// A parsed block and its version: a number that changes whenever the block is read again.
struct ParsedMarkdownBlock {
    let block: MarkdownBlock
    let start: Int
    let version: Int
}

/// The blocks of the text last parsed, so the next prefix re-reads only from the last block on.
/// The source is compared by its UTF-8 bytes, so an equivalent respelling still parses again
/// (and redraws) where `String` equality would call it unchanged.
final class MarkdownParser {
    private var source = ""
    private var normalized = ""
    private var parsed: [ParsedMarkdownBlock] = []
    private var version = 0

    func blocks(of text: String) -> [ParsedMarkdownBlock] {
        if text.utf8.count == source.utf8.count, text.utf8.elementsEqual(source.utf8) { return parsed }
        let next = MarkdownBlock.normalize(text)
        // Re-read from the block before the last when the new text extends the old (a CR at the
        // old end may join a following LF, so the old text must end on something else). The
        // last block may join the one before it once it grows: a lone "-" after a list is a
        // paragraph until its text arrives and makes it the list's next item.
        var kept = parsed
        var reread: [ParsedMarkdownBlock] = []
        var from = 0
        if !parsed.isEmpty, source.utf8.last != UInt8(ascii: "\r"),
           next.utf8.count >= normalized.utf8.count, next.utf8.starts(with: normalized.utf8) {
            reread = Array(kept.suffix(2))
            kept.removeLast(reread.count)
            from = reread[0].start
        } else {
            kept = []
        }
        version += 1
        let version = version
        parsed = kept + MarkdownBlock.parseLocated(next, from: from).map { new in
            // A block read again and found the same keeps its version, and so its drawn views.
            let same = reread.first { $0.start == new.start && $0.block == new.block }
            return ParsedMarkdownBlock(block: new.block, start: new.start, version: same?.version ?? version)
        }
        source = text
        normalized = next
        return parsed
    }
}

/// One block and the space above it. A block with the same version keeps its drawn views.
private struct MarkdownBlockView: View, Equatable {
    let parsed: ParsedMarkdownBlock
    let gap: CGFloat
    @Environment(\.intelligentTheme) private var theme

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.gap == rhs.gap && lhs.parsed.version == rhs.parsed.version && lhs.parsed.start == rhs.parsed.start
    }

    var body: some View {
        draw(parsed.block).padding(.top, gap)
    }

    @ViewBuilder private func draw(_ block: MarkdownBlock) -> some View {
        switch block {
        case let .heading(level, text):
            let metrics = switch level {
            case 1: TextMetrics(22, 1.3, weight: 640, tracking: -0.5)
            case 2: TextMetrics(19, 1.35, weight: 640, tracking: -0.3)
            default: TextMetrics(16, 1.4, weight: 640)
            }
            let heading: AccessibilityHeadingLevel = switch level {
            case 1: .h2
            case 2: .h3
            case 3: .h4
            default: .h5
            }
            words(text, metrics: metrics).accessibilityHeading(heading)
        case let .paragraph(text):
            words(text)
        case let .quote(text):
            words(text)
                .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                .clipContainer()
                .padding(.vertical, 12).padding(.leading, 19).padding(.trailing, 16)
                .background(theme.surface.color, in: UnevenRoundedRectangle(bottomTrailingRadius: 12, topTrailingRadius: 12))
                .overlay(alignment: .leading) {
                    Rectangle().fill(theme.borderStrong.color).frame(width: 3).allowsHitTesting(false)
                }
        case let .list(start, items):
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(items.enumerated()), id: \.offset) { offset, item in
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        let marker = start.map { "\($0 + offset)." } ?? "•"
                        StyledWords(AttributedString(marker), style: WordStyle(
                            metrics: TextMetrics(16, 1.65, weight: start == nil ? 400 : 560),
                            color: theme.muted, tabular: start != nil))
                            .fixedSize()
                            .frame(width: 20, alignment: .trailing)
                        words(item)
                    }
                }
            }
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
            .clipContainer()
            .accessibilityElement(children: .contain)
        case let .code(text):
            let shape = RoundedRectangle(cornerRadius: theme.radiusMd)
            OIUScrollView(.horizontal) {
                var literal = AttributedString(text)
                let _ = literal.font = Font(textPlatformFont(size: 13, weight: 400, mono: true))
                StyledWords(literal, style: WordStyle(metrics: TextMetrics(13, 1.6), color: theme.ink), preserveLines: nil)
                    .fixedSize()
                    .padding(.vertical, 14).padding(.horizontal, 16)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
            .background(theme.surface.color, in: shape)
            .clipContainer(to: shape)
        case .rule:
            Rectangle().fill(theme.border.color)
                .frame(height: 1).padding(.bottom, 20)
                .accessibilityHidden(true)
        case let .table(head, rows):
            MarkdownTable(head: head, rows: rows)
        }
    }

    private func words(_ text: String, metrics: TextMetrics = TextMetrics(16, 1.65)) -> some View {
        StyledWords(words: markdownWords(text, size: metrics.size), metrics: metrics, color: theme.ink)
    }
}

extension MarkdownBlock {
    func gap(after previous: Self?) -> CGFloat {
        if case .heading = previous { return 8 }
        if case .rule = self { return 20 }
        guard let previous else { return 0 }
        if case .heading = self { return 26 }
        if case .paragraph = previous, case .list = self { return 6 }
        return 12
    }
}

/// A Markdown span's words: its code in the monospaced face at 0.88em,
/// semibold inside strong text.
@MainActor
func markdownWords(_ source: String, size: CGFloat) -> AttributedString {
    var words = InlineText.parse(source)
    for run in words.runs where run.inlinePresentationIntent?.contains(.code) == true {
        let strong = run.inlinePresentationIntent?.contains(.stronglyEmphasized) == true
        words[run.range].font = Font(textPlatformFont(size: size * 0.88, weight: strong ? 600 : 400, mono: true))
    }
    return words
}
