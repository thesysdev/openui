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
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        let blocks = MarkdownBlock.parse(text)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(zip(blocks.indices, blocks)), id: \.0) { index, block in
                draw(block).padding(.top, block.gap(after: blocks.prefix(index).last))
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .clipContainer()
        // The source's exact bytes, so SwiftUI sees an equivalent respelling as a change.
        .id(ExactText(text: text))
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
            ScrollView(.horizontal) {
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

private extension MarkdownBlock {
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
func markdownWords(_ source: String, size: CGFloat) -> AttributedString {
    var words = InlineText.parse(source)
    for run in words.runs where run.inlinePresentationIntent?.contains(.code) == true {
        let strong = run.inlinePresentationIntent?.contains(.stronglyEmphasized) == true
        words[run.range].font = Font(textPlatformFont(size: size * 0.88, weight: strong ? 600 : 400, mono: true))
    }
    return words
}
