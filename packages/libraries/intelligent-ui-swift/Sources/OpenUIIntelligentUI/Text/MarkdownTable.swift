// A Markdown pipe table: upstream's framed table (14-point corners, a surface
// header row, hover rows, a rule under each row) in a horizontal scroll view.
// Tracks are laid out as the openui-rs port's TableTracks lays them out: each
// column gets an equal share of the width, widened to its header (headers stay
// on one line); body cells wrap inside their track. When the tracks are wider
// than the table, it scrolls.
//
// Cells are parsed and measured once (MarkdownTableStore); tracks and row
// heights come from Core Text, not from measuring views; only the rows near
// the visible part of the page are views (TableWindowedRows), and a row that
// has not changed does not redraw.
import SwiftUI

struct MarkdownTable: View {
    let head: [String]
    let rows: [[String]]
    @State private var store = MarkdownTableStore()
    @State private var available: CGFloat?
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.intelligentTheme) private var theme

    static let heading = TextMetrics(13, 1.5, weight: 560)
    static let body = TextMetrics(14, 1.5)

    var body: some View {
        let compact = (viewport?.width ?? .infinity) <= 640
        let style = TableStyle(compact: compact)
        let model = store.update(head: head, rows: rows, theme: theme)
        let inner = available.map { max(0, $0 - 2) }
        // Before the width is known, tracks are as wide as their widest cell.
        let minimums = (inner == nil ? model.widestCells : model.headerWidths).map { $0 + 2 * style.inset }
        let tracks = TableTracks(minimums: minimums, available: inner)
        let heights = store.heights(widths: tracks.widths.map { $0 - 2 * style.inset }, style: style)
        let shape = RoundedRectangle(cornerRadius: 14)
        Group {
            if let inner, tracks.width > inner + 0.5 {
                OIUScrollView(.horizontal) {
                    grid(model, widths: tracks.widths, heights: heights, style: style).padding(1)
                }
            } else {
                grid(model, widths: tracks.widths, heights: heights, style: style).padding(1)
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
        .clipContainer(to: shape)
        .overlay { shape.strokeBorder(theme.border.color, lineWidth: 1).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
    }

    private func grid(_ model: MarkdownTableStore.Model, widths: [CGFloat], heights: TableRowHeights,
                      style: TableStyle) -> some View {
        let rows = model.rows
        let theme = theme
        return VStack(alignment: .leading, spacing: 0) {
            MarkdownTableRow(cells: model.header, revision: 0, widths: widths, header: true, ruled: !rows.isEmpty,
                             style: style, theme: theme)
                .equatable()
            TableWindowedRows(heights: heights) { index in
                MarkdownTableRow(cells: rows[index].cells, revision: rows[index].revision, widths: widths,
                                 header: false, ruled: index < rows.count - 1, style: style, theme: theme)
                    .equatable()
            }
        }
    }
}

/// One row: its cells in fixed-width tracks (a header cell on one line, a body
/// cell wrapping), a hover fill and the rule below.
private struct MarkdownTableRow: View, @MainActor Equatable {
    let cells: [TableText]
    let revision: Int
    let widths: [CGFloat]
    let header: Bool
    let ruled: Bool
    let style: TableStyle
    let theme: IntelligentTheme
    @State private var hovered = false

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.revision == rhs.revision && lhs.cells.count == rhs.cells.count && lhs.widths == rhs.widths
            && lhs.header == rhs.header && lhs.ruled == rhs.ruled && lhs.style == rhs.style && lhs.theme == rhs.theme
            && (lhs.revision != 0 || zip(lhs.cells, rhs.cells).allSatisfy { $0.measurable.isEqual(to: $1.measurable) })
    }

    var body: some View {
        let metrics = header ? MarkdownTable.heading : MarkdownTable.body
        let font = textPlatformFont(size: metrics.size, weight: metrics.weight)
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                ForEach(0..<min(widths.count, cells.count), id: \.self) { column in
                    let words = cells[column]
                    words.text
                        .foregroundStyle(theme.ink.color)
                        .tint(theme.ink.color)
                        .textLineHeight(metrics.height, font: font)
                        .fixedSize(horizontal: header, vertical: true)
                        .frame(height: words.isEmpty ? 0 : nil)
                        .padding(.horizontal, style.inset)
                        .frame(width: widths[column], alignment: .topLeading)
                }
            }
            .padding(.vertical, style.padding(header: header))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(header ? theme.surface.color : hovered ? theme.surface.color.opacity(0.7) : .clear)
            if ruled {
                Rectangle().fill(theme.border.color).frame(height: 1)
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
        }
        .textSelection(.enabled)
        .onHover { inside in
            if !header { hovered = inside }
        }
    }
}

/// A Markdown table's cells, parsed once and kept between updates: an update
/// reparses from the first row that changed.
@MainActor
final class MarkdownTableStore {
    struct Row {
        let revision: Int
        let cells: [TableText]
    }

    struct Model {
        let header: [TableText]
        let rows: [Row]
        /// Each header's one-line width (headers do not wrap).
        let headerWidths: [CGFloat]
        /// Each column's widest cell on one line, header included.
        let widestCells: [CGFloat]
    }

    private var head: [String] = []
    private var columns = 0
    private var theme: IntelligentTheme?
    private var header: [TableText] = []
    private var source: [[String]] = []
    private var rows: [Row] = []
    private var revision = 0
    /// Row heights at the content widths they were measured at.
    private var measuredWidths: [CGFloat] = []
    private var measuredCompact: Bool?
    private var heightsMeasured: [CGFloat] = []

    func update(head: [String], rows newRows: [[String]], theme: IntelligentTheme) -> Model {
        let columns = newRows.reduce(head.count) { max($0, $1.count) }
        if head != self.head || columns != self.columns || theme != self.theme {
            self.head = head
            self.columns = columns
            self.theme = theme
            let style = WordStyle(metrics: MarkdownTable.heading, color: theme.ink)
            header = (0..<columns).map { TableText.markdown($0 < head.count ? head[$0] : "", style: style, theme: theme) }
            source = []
            rows = []
            heightsMeasured = []
        }
        var first = 0
        let shared = min(source.count, newRows.count)
        while first < shared, source[first] == newRows[first] { first += 1 }
        if first < rows.count {
            source.removeSubrange(first...)
            rows.removeSubrange(first...)
            if heightsMeasured.count > first { heightsMeasured.removeSubrange(first...) }
        }
        let style = WordStyle(metrics: MarkdownTable.body, color: theme.ink)
        for values in newRows[first...] {
            revision += 1
            source.append(values)
            rows.append(Row(revision: revision, cells: (0..<columns).map {
                TableText.markdown($0 < values.count ? values[$0] : "", style: style, theme: theme)
            }))
        }
        var widest = header.map(\.width)
        for row in rows {
            for (column, cell) in row.cells.enumerated() where cell.width > widest[column] { widest[column] = cell.width }
        }
        return Model(header: header, rows: rows, headerWidths: header.map(\.width), widestCells: widest)
    }

    /// Each row's height, rule included, with its cells wrapped at `widths` (inside the padding).
    func heights(widths: [CGFloat], style: TableStyle) -> TableRowHeights {
        if widths != measuredWidths || style.compact != measuredCompact {
            measuredWidths = widths
            measuredCompact = style.compact
            heightsMeasured = []
        }
        let line = MarkdownTable.body.height ?? MarkdownTable.body.size
        let padding = 2 * style.padding(header: false)
        for row in rows[heightsMeasured.count...] {
            let lines = zip(row.cells, widths).map { $0.lines(at: $1) }.max() ?? 0
            heightsMeasured.append(CGFloat(lines) * line + padding + 1)
        }
        return TableRowHeights(heights: heightsMeasured)
    }
}
