// Table: upstream's lib/Table over react-components' Table. The pinned
// library leaves the look to react-components, whose table styles were not
// archived with it, so the table borrows the Markdown table's frame, radius,
// header fill, type and padding (openui-rs's ruling, CONFORMANCE.md #178).
// Cells keep to one line, as react-components' `white-space: nowrap` does;
// each track takes an equal share of the width and grows to its widest cell,
// and the table scrolls sideways when the tracks are wider than it.
import OpenUI
import SwiftUI

/// Each row lists its cells in column order; a cell may be a component. Number columns align right.
@OpenUIName("Table")
@OpenUIComponent
struct OIUTable: View {
    var columns: [String]
    var rows: [[OpenUIValue]]
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.intelligentTheme) private var theme
    @State private var available: CGFloat? = nil

    var body: some View {
        let data = TableData(columns: columns, rows: rows)
        let style = TableStyle(compact: (viewport?.width ?? .infinity) <= 640)
        let shape = RoundedRectangle(cornerRadius: 14)
        ScrollView(.horizontal) {
            TableTrackLayout(available: available.map { max(0, $0 - 2) }) {
                ForEach(0..<(data.rows.count + 1), id: \.self) { row in
                    ForEach(0..<data.columns.count, id: \.self) { column in
                        cell(data, row: row, column: column, style: style)
                            .layoutValue(key: TableCellPosition.self, value: .init(row: row, column: column))
                    }
                }
            }
            .padding(1)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
        .clipContainer(to: shape)
        .overlay { shape.strokeBorder(theme.border.color, lineWidth: 1).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
    }

    private func cell(_ data: TableData, row: Int, column: Int, style: TableStyle) -> some View {
        let header = row == 0
        let right = data.rightAligned[column]
        let cells = header ? [] : data.rows[row - 1]
        return VStack(spacing: 0) {
            Group {
                if header {
                    // A header shows its text as it is: upstream doesn't pass it through Markdown.
                    StyledWords(words: AttributedString(data.columns[column]), metrics: MarkdownTable.heading, color: theme.ink)
                } else if column < cells.count {
                    switch cells[column] {
                    case let .text(text):
                        StyledWords(words: markdownWords(text, size: MarkdownTable.body.size), metrics: MarkdownTable.body,
                                    color: theme.ink)
                    case let .element(value):
                        HStack(spacing: 0) { OpenUIRender(value) }
                    }
                }
            }
            .fixedSize()
            .padding(.vertical, style.padding(header: header))
            .padding(.horizontal, style.inset)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: right ? .trailing : .leading)
            .background(header ? theme.surface.color : .clear)
            if row < data.rows.count {
                Rectangle().fill(theme.border.color).frame(height: 1)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
        }
    }
}

/// The Markdown table's padding, which react-components' table styles stand in for.
struct TableStyle: Equatable {
    let compact: Bool
    var inset: CGFloat { compact ? 12 : 16 }
    func padding(header: Bool) -> CGFloat { header || compact ? 11 : 13 }
}

struct TableCellPosition: LayoutValueKey {
    struct Position: Equatable {
        var row: Int
        var column: Int
    }
    static let defaultValue = Position(row: 0, column: 0)
}

/// Tracks of `max(widest cell, an equal share of the width)`, rows as tall
/// as their tallest cell.
struct TableTrackLayout: Layout {
    /// The width inside the table's border; nil before it is known.
    let available: CGFloat?

    private func geometry(_ subviews: Subviews) -> (widths: [CGFloat], heights: [CGFloat]) {
        let columns = (subviews.map { $0[TableCellPosition.self].column }.max() ?? -1) + 1
        let rows = (subviews.map { $0[TableCellPosition.self].row }.max() ?? -1) + 1
        var minimums = [CGFloat](repeating: 0, count: columns)
        var heights = [CGFloat](repeating: 0, count: rows)
        for subview in subviews {
            let position = subview[TableCellPosition.self]
            let size = subview.sizeThatFits(.unspecified)
            minimums[position.column] = max(minimums[position.column], size.width)
            heights[position.row] = max(heights[position.row], size.height)
        }
        return (TableTracks(minimums: minimums, available: available).widths, heights)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let (widths, heights) = geometry(subviews)
        return CGSize(width: widths.reduce(0, +), height: heights.reduce(0, +))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (widths, heights) = geometry(subviews)
        var xs: [CGFloat] = [0], ys: [CGFloat] = [0]
        for width in widths { xs.append(xs[xs.count - 1] + width) }
        for height in heights { ys.append(ys[ys.count - 1] + height) }
        for subview in subviews {
            let position = subview[TableCellPosition.self]
            subview.place(at: CGPoint(x: bounds.minX + xs[position.column], y: bounds.minY + ys[position.row]),
                          anchor: .topLeading,
                          proposal: ProposedViewSize(width: widths[position.column], height: heights[position.row]))
        }
    }
}

/// Each track gets an equal share and expands to its minimum. A track that
/// overflows does not shrink its neighbours (openui-rs's TableTracks).
struct TableTracks: Equatable {
    let widths: [CGFloat]
    let width: CGFloat

    init(minimums: [CGFloat], available: CGFloat?) {
        let share = (available ?? 0) / CGFloat(max(1, minimums.count))
        widths = minimums.map { max($0, share) }
        width = widths.reduce(0, +)
    }
}
