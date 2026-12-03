// Table: upstream's lib/Table over react-components' Table. The pinned
// library leaves the look to react-components, whose table styles were not
// archived with it, so the table borrows the Markdown table's frame, radius,
// header fill, type and padding (openui-rs's ruling, CONFORMANCE.md #178).
// Cells keep to one line, as react-components' `white-space: nowrap` does;
// each track takes an equal share of the width and grows to its widest cell,
// and the table scrolls sideways when the tracks are wider than it.
//
// Drawn for long, streamed tables: rows are parsed and measured once
// (TableStore), tracks come from those measurements rather than from the
// views, and the body rows sit in a LazyVStack, so only rows on screen are
// views and an update that appends rows redraws none of the rows already
// shown.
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
    @State private var store = TableStore()
    /// The width inside the frame; nil before the first layout.
    @State private var available: CGFloat? = nil
    /// Counts the changes to the widest drawn component of a column (the widths are in the store).
    @State private var componentWidthChanges = 0

    /// The height of each row with a component, as drawn.
    @State private var componentRowHeights: [Int: CGFloat] = [:]

    var body: some View {
        let model = store.update(columns: columns, rows: rows, theme: theme)
        let style = TableStyle(compact: (viewport?.width ?? .infinity) <= 640)
        let _ = componentWidthChanges
        let componentWidths = store.componentWidths()
        let minimums = model.textWidths.indices.map {
            max(model.textWidths[$0], componentWidths[$0] ?? 0) + 2 * style.inset
        }
        let inner = available.map { max(0, $0 - 2) }
        let tracks = TableTracks(minimums: minimums, available: inner)
        let shape = RoundedRectangle(cornerRadius: 14)
        // One scroll view whether the tracks fit or not: the rows and the components in them stay
        // the same views when a column's width tips the table over the width it has (thesys #131).
        let overflows = inner.map { tracks.width > $0 + 0.5 } ?? false
        OIUScrollView(.horizontal) {
            grid(model, widths: tracks.widths, style: style).padding(1)
        }
        .scrollDisabled(!overflows)
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
        .clipContainer(to: shape)
        .overlay { shape.strokeBorder(theme.border.color, lineWidth: 1).allowsHitTesting(false) }
        .accessibilityElement(children: .contain)
    }

    private func grid(_ model: TableStore.Model, widths: [CGFloat], style: TableStyle) -> some View {
        let rows = model.rows
        let right = model.rightAligned
        let theme = theme
        let store = store
        let reportWidth = { (row: Int, column: Int, component: OpenUIValue, width: CGFloat) in
            if store.measured(component, row: row, column: column, width: width) { componentWidthChanges &+= 1 }
        }
        // A row that no longer has a component is as tall as its text again.
        let measuredHeights = componentRowHeights.filter { $0.key < rows.count && rows[$0.key].hasElements }
        let lineHeight = MarkdownTable.body.height ?? MarkdownTable.body.size
        let heights = TableRowHeights(count: rows.count, uniform: lineHeight + 2 * style.padding(header: false) + 1,
                                      measured: measuredHeights)
        return VStack(alignment: .leading, spacing: 0) {
            TableRowView(row: model.header, widths: widths, rightAligned: right, header: true,
                         ruled: !rows.isEmpty, style: style, theme: theme)
                .equatable()
            TableWindowedRows(heights: heights) { index in
                TableRowView(row: rows[index], widths: widths, rightAligned: right, header: false,
                             ruled: index < rows.count - 1, style: style, theme: theme,
                             measured: { column, component, width in reportWidth(index, column, component, width) },
                             measuredHeight: { height in
                                 if abs((componentRowHeights[index] ?? 0) - height) > 0.5 { componentRowHeights[index] = height }
                             })
                    .equatable()
            }
        }
        // The rows are as tall as they are, whatever height the table is offered. Offered less
        // (a table outside a vertical scroll view), a stack shares the height out among its rows
        // with a new proposal for each, and every row of a long table is measured again on every
        // streamed chunk.
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// The Markdown table's padding, which react-components' table styles stand in for.
struct TableStyle: Equatable {
    let compact: Bool
    var inset: CGFloat { compact ? 12 : 16 }
    func padding(header: Bool) -> CGFloat { header || compact ? 11 : 13 }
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
