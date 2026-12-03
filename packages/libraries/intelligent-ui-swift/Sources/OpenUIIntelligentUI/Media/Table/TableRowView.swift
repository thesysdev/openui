// One Table row: its cells in fixed-width tracks, the rule below it. A row is
// equal to another when it is the same parse at the same tracks, so a
// streamed update that appends rows leaves the rows on screen untouched.
import OpenUI
import SwiftUI

struct TableRowView: View, @MainActor Equatable {
    let row: TableStore.Row
    let widths: [CGFloat]
    let rightAligned: [Bool]
    let header: Bool
    /// Draws the 1-point rule below the row (every row but the last).
    let ruled: Bool
    let style: TableStyle
    let theme: IntelligentTheme
    /// Reports a component cell's width (its column, the component, the width), so its column
    /// can be as wide as it.
    var measured: ((Int, OpenUIValue, CGFloat) -> Void)? = nil
    /// Reports the height of a row with a component, rule included.
    var measuredHeight: ((CGFloat) -> Void)? = nil

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.row == rhs.row && lhs.widths == rhs.widths && lhs.rightAligned == rhs.rightAligned
            && lhs.header == rhs.header && lhs.ruled == rhs.ruled && lhs.style == rhs.style && lhs.theme == rhs.theme
    }

    var body: some View {
        if row.hasElements, let measuredHeight {
            content.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { measuredHeight($0 + (ruled ? 0 : 1)) }
        } else {
            content
        }
    }

    @ViewBuilder private var content: some View {
        let metrics = header ? MarkdownTable.heading : MarkdownTable.body
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(0..<min(widths.count, row.cells.count), id: \.self) { column in
                    cell(row.cells[column], column: column, lineHeight: metrics.height ?? metrics.size)
                        .padding(.horizontal, style.inset)
                        .frame(width: widths[column], alignment: rightAligned[column] ? .trailing : .leading)
                }
            }
            .padding(.vertical, style.padding(header: header))
            .background(header ? theme.surface.color : .clear)
            if ruled {
                Rectangle().fill(theme.border.color).frame(height: 1)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
        }
        .textSelection(.enabled)
    }

    @ViewBuilder private func cell(_ cell: TableStore.Cell, column: Int, lineHeight: CGFloat) -> some View {
        switch cell {
        case let .text(words):
            // One line, its glyphs centred in the CSS line box.
            words.text
                .foregroundStyle(theme.ink.color)
                .tint(theme.ink.color)
                .lineLimit(1)
                .fixedSize()
                .frame(height: words.isEmpty ? 0 : lineHeight)
        case let .element(value):
            HStack(spacing: 0) { OpenUIRender(value) }
                .fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { measured?(column, value, $0) }
        case .empty:
            EmptyView()
        }
    }
}
