// The rows of a long table that are views: those near the visible part of
// the page's vertical scroll view. The rest are space of the right height.
// LazyVStack would do this, but inside the library's flex layout it builds
// every row a streamed update appends, and inside a horizontal scroll view
// it builds every row; this window reads the nearest *vertical* scroll
// view, so a wide table that scrolls sideways stays windowed too.
import SwiftUI

/// Rows' heights: one height for every row, except rows measured as drawn.
/// Each height includes the 1-point rule below the row.
struct TableRowHeights: Equatable {
    let count: Int
    let uniform: CGFloat
    /// The rows drawn at another height (a row with a component), by index.
    let measured: [Int: CGFloat]
    /// `offsets[i]` is the top of row i, when some row is measured.
    private let offsets: [CGFloat]?

    /// Rows of the given heights.
    init(heights: [CGFloat]) {
        count = heights.count
        uniform = max(1, heights.last ?? 1)
        measured = [:]
        var offsets = [CGFloat](repeating: 0, count: heights.count + 1)
        for (index, height) in heights.enumerated() { offsets[index + 1] = offsets[index] + height }
        self.offsets = offsets
    }

    init(count: Int, uniform: CGFloat, measured: [Int: CGFloat] = [:]) {
        self.count = count
        self.uniform = max(1, uniform)
        let measured = measured.filter { $0.key < count }
        self.measured = measured
        if measured.isEmpty {
            offsets = nil
        } else {
            var offsets = [CGFloat](repeating: 0, count: count + 1)
            for index in 0..<count { offsets[index + 1] = offsets[index] + (measured[index] ?? self.uniform) }
            self.offsets = offsets
        }
    }

    /// The top of row `index` (the end of the rows for `count`).
    func offset(_ index: Int) -> CGFloat {
        let index = max(0, min(count, index))
        return offsets?[index] ?? CGFloat(index) * uniform
    }

    /// All rows, less the rule the last row does not draw.
    var total: CGFloat { count == 0 ? 0 : offset(count) - 1 }

    /// The row at `y`; past the end, rows continue at the uniform height.
    func index(at y: CGFloat) -> Int {
        guard y > 0 else { return 0 }
        guard let offsets else { return Int(min(y / uniform, CGFloat(Int.max / 2))) }
        let end = offsets[count]
        if y >= end { return count + Int(min((y - end) / uniform, CGFloat(Int.max / 4))) }
        var low = 0, high = count
        while low + 1 < high {
            let middle = (low + high) / 2
            if offsets[middle] <= y { low = middle } else { high = middle }
        }
        return low
    }
}

/// A range of rows, in whole blocks, not clamped to the row count (so a table
/// growing below the screen keeps its window).
struct TableRowWindow: Equatable {
    var start: Int
    var end: Int

    static let block = 16
    static let initial = TableRowWindow(start: 0, end: 3 * block)
    static let all = TableRowWindow(start: 0, end: Int.max)

    /// The rows within a block of `visible`, a rectangle in the rows' own coordinates.
    static func around(_ visible: CGRect?, heights: TableRowHeights) -> Self {
        guard let visible, visible.height > 0 else { return .all }
        let first = heights.index(at: visible.minY) - block / 2
        let last = heights.index(at: visible.maxY) + 1 + block / 2
        let start = max(0, first) / block * block
        let end = max(start + block, (last + block - 1) / block * block)
        return Self(start: start, end: end)
    }
}

/// The rows in `window`, between spacers as tall as the rows they stand for.
struct TableWindowedRows<Row: View>: View {
    let heights: TableRowHeights
    let row: (Int) -> Row
    @State private var window = TableRowWindow.initial

    var body: some View {
        let first = min(window.start, heights.count)
        let last = max(first, min(window.end, heights.count))
        let below = heights.total - (last == heights.count ? heights.total : heights.offset(last))
        VStack(alignment: .leading, spacing: 0) {
            if first > 0 { Color.clear.frame(height: heights.offset(first)).accessibilityHidden(true) }
            ForEach(first..<last, id: \.self) { index in row(index) }
            if below > 0 { Color.clear.frame(height: below).accessibilityHidden(true) }
        }
        .modifier(TableWindowReader(heights: heights, window: $window))
    }
}

/// Keeps `window` on the rows the scroll view shows. Its own type, not generic over the row view:
/// the geometry closure is Sendable and may not capture a generic row type.
private struct TableWindowReader: ViewModifier {
    let heights: TableRowHeights
    @Binding var window: TableRowWindow

    func body(content: Content) -> some View {
        content.onGeometryChange(for: TableRowWindow.self) { proxy in
            TableRowWindow.around(proxy.bounds(of: .scrollView(axis: .vertical)), heights: heights)
        } action: { window = $0 }
    }
}
