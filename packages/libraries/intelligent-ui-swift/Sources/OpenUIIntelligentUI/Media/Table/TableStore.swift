// A Table's rows, parsed once and kept between updates. A streamed table
// grows by appending rows, and its last row changes while it arrives: an
// update reparses only from the first row that differs, so earlier rows keep
// their parsed cells, their measured widths and their revision (which lets
// their views skip `body`).
import OpenUI
import SwiftUI

@MainActor
final class TableStore {
    enum Cell {
        case text(TableText)
        /// A component, drawn as itself.
        case element(OpenUIValue)
        /// A short row's missing cell.
        case empty
    }

    /// One parsed row. Two rows are equal when they are the same parse of the same row.
    struct Row: Equatable {
        let revision: Int
        let cells: [Cell]
        /// Whether a cell is a component (the row's height is then its tallest cell's).
        let hasElements: Bool

        static func == (lhs: Self, rhs: Self) -> Bool { lhs.revision == rhs.revision }
    }

    /// What the table draws, as of the last update.
    struct Model {
        let header: Row
        let rows: [Row]
        /// The widest text in each column, header included, padding excluded.
        let textWidths: [CGFloat]
        let rightAligned: [Bool]
    }

    private var columns: [String] = []
    private var theme: IntelligentTheme?
    private var header = Row(revision: 0, cells: [], hasElements: false)
    private var source: [[OpenUIValue]] = []
    private var rows: [Row] = []
    /// Each row's text widths and each cell's alignment vote, by column.
    private var widths: [[CGFloat]] = []
    private var votes: [[TableData.Alignment]] = []
    private var numbers: [Int] = []
    private var others: [Int] = []
    private var textWidths: [CGFloat] = []
    private var revision = 0
    /// Each component cell's width as drawn, by column then row. A cell that is no longer a
    /// component keeps its entry, which `componentWidths()` passes over.
    private var drawnWidths: [Int: [Int: CGFloat]] = [:]

    /// The widest drawn component in each column, among the cells that are components now.
    func componentWidths() -> [Int: CGFloat] {
        drawnWidths.compactMapValuesWithKeys { column, byRow in widest(byRow, column: column) }
    }

    /// Records a component cell's width as drawn. True when its column's widest component changed.
    /// A view on its way out reports too, after the view that replaced it and with no width: only
    /// the component the cell holds now counts.
    func measured(_ component: OpenUIValue, row: Int, column: Int, width: CGFloat) -> Bool {
        guard row < rows.count, column < rows[row].cells.count, case let .element(current) = rows[row].cells[column],
              case let .element(held) = current.kind, case let .element(reported) = component.kind, held === reported
        else { return false }
        let before = widest(drawnWidths[column] ?? [:], column: column)
        drawnWidths[column, default: [:]][row] = width
        let after = widest(drawnWidths[column] ?? [:], column: column)
        return abs((before ?? 0) - (after ?? 0)) > 0.5
    }

    private func widest(_ byRow: [Int: CGFloat], column: Int) -> CGFloat? {
        var widest: CGFloat? = nil
        for (row, width) in byRow where row < rows.count && column < rows[row].cells.count {
            guard case .element = rows[row].cells[column], width > widest ?? -1 else { continue }
            widest = width
        }
        return widest
    }

    func update(columns: [String], rows newRows: [[OpenUIValue]], theme: IntelligentTheme) -> Model {
        if columns != self.columns || theme != self.theme {
            reset(columns: columns, theme: theme)
        }
        let count = columns.count
        // The first row that changed; rows before it keep their parse.
        var first = 0
        let shared = min(source.count, newRows.count)
        while first < shared, source[first].prefix(count).elementsEqual(newRows[first].prefix(count)) {
            refreshElements(row: first, from: newRows[first])
            first += 1
        }
        let removed = first < rows.count
        if removed {
            for index in first..<rows.count {
                for (column, vote) in votes[index].enumerated() { tally(vote, column: column, by: -1) }
            }
            source.removeSubrange(first...)
            rows.removeSubrange(first...)
            widths.removeSubrange(first...)
            votes.removeSubrange(first...)
        }
        let style = WordStyle(metrics: MarkdownTable.body, color: theme.ink)
        for values in newRows[first...] {
            let values = Array(values.prefix(count))
            var cells: [Cell] = []
            var rowWidths = [CGFloat](repeating: 0, count: count)
            var rowVotes: [TableData.Alignment] = []
            var hasElements = false
            for (column, value) in values.enumerated() {
                let vote = TableData.alignment(of: value)
                rowVotes.append(vote)
                tally(vote, column: column, by: 1)
                switch TableData.cell(value) {
                case let .text(text):
                    let words = TableText.markdown(text, style: style, theme: theme)
                    rowWidths[column] = words.width
                    cells.append(.text(words))
                case let .element(value):
                    hasElements = true
                    cells.append(.element(value))
                }
            }
            while cells.count < count { cells.append(.empty) }
            revision += 1
            source.append(values)
            rows.append(Row(revision: revision, cells: cells, hasElements: hasElements))
            widths.append(rowWidths)
            votes.append(rowVotes)
            if !removed {
                for column in 0..<count { textWidths[column] = max(textWidths[column], rowWidths[column]) }
            }
        }
        if removed { recountWidths() }
        let right = (0..<count).map { numbers[$0] > 0 && others[$0] == 0 }
        return Model(header: header, rows: rows, textWidths: textWidths, rightAligned: right)
    }

    /// An unchanged row's components, taken from the new values. The runtime draws a component
    /// cell by the element object itself (`OpenUIRender`), and an update that re-evaluates the
    /// rows makes new objects for equal components: a row kept with its old ones would draw
    /// nothing there. The row keeps its parsed text and widths, and redraws.
    private func refreshElements(row index: Int, from values: [OpenUIValue]) {
        guard rows[index].hasElements else { return }
        var cells = rows[index].cells
        var changed = false
        for (column, value) in values.prefix(cells.count).enumerated() {
            guard case let .element(new) = value.kind, case let .element(old) = cells[column],
                  case let .element(drawn) = old.kind, drawn !== new else { continue }
            cells[column] = .element(value)
            changed = true
        }
        guard changed else { return }
        revision += 1
        source[index] = Array(values.prefix(columns.count))
        rows[index] = Row(revision: revision, cells: cells, hasElements: true)
    }

    private func tally(_ vote: TableData.Alignment, column: Int, by step: Int) {
        switch vote {
        case .ignored: break
        case .number: numbers[column] += step
        case .other: others[column] += step
        }
    }

    private func recountWidths() {
        textWidths = headerWidths
        for row in widths {
            for (column, width) in row.enumerated() where width > textWidths[column] { textWidths[column] = width }
        }
    }

    private var headerWidths: [CGFloat] = []

    private func reset(columns: [String], theme: IntelligentTheme) {
        self.columns = columns
        self.theme = theme
        let style = WordStyle(metrics: MarkdownTable.heading, color: theme.ink)
        // A header shows its text as it is: upstream doesn't pass it through Markdown.
        let words = columns.map { TableText.plain($0, style: style, theme: theme) }
        revision += 1
        header = Row(revision: revision, cells: words.map { .text($0) }, hasElements: false)
        headerWidths = words.map(\.width)
        textWidths = headerWidths
        source = []
        rows = []
        widths = []
        votes = []
        numbers = Array(repeating: 0, count: columns.count)
        others = Array(repeating: 0, count: columns.count)
    }
}

private extension Dictionary {
    func compactMapValuesWithKeys<T>(_ transform: (Key, Value) -> T?) -> [Key: T] {
        var result: [Key: T] = [:]
        for (key, value) in self { if let new = transform(key, value) { result[key] = new } }
        return result
    }
}
