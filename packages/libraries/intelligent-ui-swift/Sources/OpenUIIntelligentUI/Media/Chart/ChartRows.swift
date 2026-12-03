// What every Chart branch reads from its rows (openui-rs's ChartRows): the
// keys in JavaScript's Object.keys order, the category key, JavaScript's
// Number() of a cell, and the six-colour palette upstream's wrapper rotates.
import OpenUI
import SwiftUI

/// The props of one Chart, as its branches read them.
struct ChartInput {
    let type: OIUChartType
    let rows: [OIUChartRow]
    let x: String?
    let series: [String]?
    let format: OIUChartFormat?
    let stacked: Bool?
    let height: Double?
}

enum ChartRows {
    typealias Field = OIUChartRow.Field

    /// Upstream returns null (no box, no sibling margin) for a Chart with no
    /// rows or no category key. Only the first row is needed to answer that.
    static func hasNoRowsOrCategory(_ input: ChartInput) -> Bool {
        guard let first = input.rows.first else { return true }
        return category(input, first: OIUFn.jsOrdered(first.fields, key: \.name)).isEmpty
    }

    static func category(_ input: ChartInput, first: [Field]) -> String {
        if let x = input.x, !x.isEmpty { return x }
        return first.first { $0.value.stringValue != nil }?.name ?? first.first?.name ?? ""
    }

    /// Number(cell) for the chart schema's numbers and strings. A missing
    /// cell is already treated as zero by both callers.
    static func number(_ cell: OpenUIValue?) -> Double {
        guard let cell else { return 0 }
        if let number = cell.numberValue { return number }
        if let boolean = cell.boolValue { return boolean ? 1 : 0 }
        guard let units = OIUFn.units(cell) else { return 0 }
        return OIUFn.jsNumber(OIUFn.trim(units))
    }
}

enum ChartPalette {
    // The wrapper rotates the raw palette before the components distribute
    // colours across their final keys. Narrowing can change the two counts.
    static func index(_ index: Int, paletteCount: Int, itemCount: Int) -> Int {
        let middle = paletteCount / 2
        let distributed: Int
        switch itemCount {
        case 1: distributed = middle
        case 2: distributed = index == 0 ? max(0, middle - 1) : min(paletteCount - 1, middle + 1)
        default: distributed = (middle + index - (itemCount - 1) / 2 + paletteCount) % paletteCount
        }
        if paletteCount > 2 && paletteCount.isMultiple(of: 2) {
            return (distributed + paletteCount - 1) % paletteCount
        }
        return distributed
    }

    static func colour(_ index: Int, in theme: IntelligentTheme) -> Color {
        token(index, in: theme).color
    }

    static func token(_ index: Int, in theme: IntelligentTheme) -> ThemeColor {
        switch index % 6 {
        case 0: theme.chart1
        case 1: theme.chart2
        case 2: theme.chart3
        case 3: theme.chart4
        case 4: theme.chart5
        default: theme.chart6
        }
    }

    static func polarColour(_ index: Int, in theme: IntelligentTheme, highlighted: Bool, dimmed: Bool) -> Color {
        var colour = token(index, in: theme)
        if highlighted {
            colour.red *= 1.08
            colour.green *= 1.08
            colour.blue *= 1.08
        }
        if dimmed { colour.alpha *= 0.4 }
        return colour.color
    }
}

/// Shared native tooltip treatment. The surrounding plot supplies its own
/// hover selection and value formatting.
struct ChartTooltip: View {
    let text: String

    var body: some View {
        Text(verbatim: text)
            .id(ExactText(text: text))
            .font(.caption)
            .padding(6)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 4))
            .allowsHitTesting(false)
    }
}
