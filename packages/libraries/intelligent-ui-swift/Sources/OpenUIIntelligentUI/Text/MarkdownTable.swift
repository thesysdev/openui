// A Markdown pipe table: upstream's framed table (14-point corners, a surface
// header row, hover rows, a rule under each row) in a horizontal scroll view.
// Tracks are laid out as the openui-rs port's TableTracks lays them out: each
// column gets an equal share of the width, widened to its header (headers stay
// on one line); body cells wrap inside their track. When the tracks are wider
// than the table, it scrolls.
import SwiftUI

struct MarkdownTable: View {
    let head: [String]
    let rows: [[String]]
    @State private var available: CGFloat?
    @State private var hoveredRow: Int?
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.intelligentTheme) private var theme

    static let heading = TextMetrics(13, 1.5, weight: 560)
    static let body = TextMetrics(14, 1.5)

    var body: some View {
        let compact = (viewport?.width ?? .infinity) <= 640
        let columns = rows.reduce(head.count) { max($0, $1.count) }
        let shape = RoundedRectangle(cornerRadius: 14)
        ScrollView(.horizontal) {
            MarkdownTableLayout(columns: columns, available: available.map { max(0, $0 - 2) }) {
                ForEach(0..<(rows.count + 1), id: \.self) { row in
                    let values = row == 0 ? head : rows[row - 1]
                    ForEach(0..<columns, id: \.self) { column in
                        cell(values.indices.contains(column) ? values[column] : "", row: row, compact: compact)
                            .layoutValue(key: MarkdownCell.self, value: MarkdownCell.Position(row: row, column: column))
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

    private func cell(_ text: String, row: Int, compact: Bool) -> some View {
        let header = row == 0
        let padding: CGFloat = header || compact ? 11 : 13
        let divider = row < rows.count
        return VStack(spacing: 0) {
            StyledWords(words: markdownWords(text, size: header ? Self.heading.size : Self.body.size),
                        metrics: header ? Self.heading : Self.body, color: theme.ink)
                .fixedSize(horizontal: header, vertical: true)
                .padding(.vertical, padding)
                .padding(.horizontal, compact ? 12 : 16)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(header ? theme.surface.color : hoveredRow == row ? theme.surface.color.opacity(0.7) : .clear)
            if divider {
                Rectangle().fill(theme.border.color).frame(height: 1)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
        }
        .onHover { inside in
            guard !header else { return }
            if inside { hoveredRow = row } else if hoveredRow == row { hoveredRow = nil }
        }
    }
}

private struct MarkdownCell: LayoutValueKey {
    struct Position: Equatable {
        var row: Int
        var column: Int
    }
    static let defaultValue = Position(row: 0, column: 0)
}

/// Tracks of `max(header width, an equal share of the width)`, rows as tall
/// as their tallest cell at its track's width.
private struct MarkdownTableLayout: Layout {
    let columns: Int
    /// The width inside the table's border; nil before it is known.
    let available: CGFloat?

    private func geometry(_ subviews: Subviews) -> (widths: [CGFloat], heights: [CGFloat]) {
        var widths = Array(repeating: CGFloat.zero, count: columns)
        let rowCount = (subviews.map { $0[MarkdownCell.self].row }.max() ?? -1) + 1
        let share = available.map { $0 / CGFloat(max(1, columns)) }
        for subview in subviews {
            let position = subview[MarkdownCell.self]
            guard position.row == 0 || share == nil else { continue }
            widths[position.column] = max(widths[position.column], subview.sizeThatFits(.unspecified).width)
        }
        if let share { widths = widths.map { max($0, share) } }
        var heights = Array(repeating: CGFloat.zero, count: rowCount)
        for subview in subviews {
            let position = subview[MarkdownCell.self]
            let size = subview.sizeThatFits(ProposedViewSize(width: widths[position.column], height: nil))
            heights[position.row] = max(heights[position.row], size.height)
        }
        return (widths, heights)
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
            let position = subview[MarkdownCell.self]
            subview.place(at: CGPoint(x: bounds.minX + xs[position.column], y: bounds.minY + ys[position.row]),
                          anchor: .topLeading,
                          proposal: ProposedViewSize(width: widths[position.column], height: heights[position.row]))
        }
    }
}
