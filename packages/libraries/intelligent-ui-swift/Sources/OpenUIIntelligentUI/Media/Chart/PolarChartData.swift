// Pie and donut slices (openui-rs's PolarChartData, without its radar and
// radial additions): one slice per row, valued by the first series key,
// sorted by value, with the legend's shares and the tooltip's values.
import Foundation
import OpenUI

struct PolarChartData {
    // JavaScript compares category labels by code units, not canonical equivalence.
    typealias Label = ExactText

    struct Slice: Identifiable, Equatable {
        let id: Int
        let label: Label
        let value: Double
        let colourIndex: Int
    }

    let slices: [Slice]
    let isPercentage: Bool

    init?(_ input: ChartInput) {
        guard let row = input.rows.first else { return nil }
        let first = OIUFn.jsOrdered(row.fields, key: \.name)
        let category = Label(ChartRows.category(input, first: first))
        guard !category.text.isEmpty else { return nil }

        let series: Label
        if let key = input.series?.first {
            series = Label(key)
        } else {
            series = Label(first.first {
                Label($0.name) != category && $0.value.numberValue != nil
            }?.name ?? "")
        }

        let sorted = input.rows.map { item -> (label: Label, value: Double) in
            var categoryCell: OpenUIValue?
            var valueCell: OpenUIValue?
            for field in item.fields {
                let key = Label(field.name)
                if key == category { categoryCell = field.value }
                if key == series { valueCell = field.value }
            }
            let label = categoryCell?.stringValue ?? categoryCell?.numberValue.map(OIUFn.numberText)
                ?? categoryCell?.boolValue.map(String.init) ?? (categoryCell?.isNull == true ? "null" : "undefined")
            let value = ChartRows.number(valueCell)
            return (Label(label), value == 0 || value.isNaN ? 0 : value)
        }.sorted { $0.value > $1.value }
        slices = sorted.enumerated().map { index, row in
            // Both the input palette and distributed slice list have the same
            // count here. The upstream wrapper's rotation leaves them in order.
            Slice(id: index, label: row.label, value: row.value, colourIndex: index % 6)
        }
        isPercentage = input.format == .percent
    }

    func liveHiddenKeys(_ hidden: Set<Label>) -> Set<Label> {
        guard !hidden.isEmpty else { return [] }
        let kept = Set(slices.lazy.map(\.label).filter { hidden.contains($0) })
        return kept.count < slices.count ? kept : []
    }

    func toggling(_ label: Label, in hidden: Set<Label>) -> Set<Label> {
        var hidden = hidden
        // The upstream guard counts rows minus hidden labels. Repeated
        // categories consequently toggle together, even when all rows match.
        if hidden.remove(label) == nil, slices.count - hidden.count > 1 {
            hidden.insert(label)
        }
        return hidden
    }

    func visibleTotal(hiding hidden: Set<Label>) -> Double {
        slices.reduce(0) { hidden.contains($1.label) ? $0 : $0 + $1.value }
    }

    func legendValue(_ slice: Slice, total: Double) -> String {
        Self.fixedPercent(total > 0 ? (slice.value / total) * 100 : 0)
    }

    func tooltipValue(_ slice: Slice, total: Double, locale: Locale) -> String {
        if isPercentage {
            return total == 0 ? "0%" : Self.fixedPercent((slice.value / total) * 100)
        }
        return Self.tooltipNumber(slice.value, locale: locale)
    }

    static func tooltipNumber(_ value: Double, locale: Locale) -> String {
        var magnitude = abs(value)
        let sign = value < 0 ? "-" : ""
        if magnitude < 100_000 {
            return sign + magnitude.formatted(
                .number.precision(.fractionLength(0...3)).rounded(rule: .toNearestOrAwayFromZero).locale(locale)
            )
        }
        var unit = ""
        for suffix in ["K", "M", "B", "T"] where magnitude >= 1_000 {
            magnitude /= 1_000
            unit = suffix
        }
        return sign + OIUFn.numberText(floor(magnitude * 10) / 10) + unit
    }

    private static func fixedPercent(_ value: Double) -> String {
        let magnitude = abs(value)
        guard value.isFinite, magnitude < 1e21 else {
            return OIUFn.numberText(value) + "%"
        }
        // At one decimal place, .25 is the exactly representable tie
        // where libc rounds toward even and JavaScript rounds away from zero.
        let whole = floor(magnitude)
        if magnitude - whole == 0.25 {
            return (value < 0 ? "-" : "") + String(format: "%.0f", whole) + ".3%"
        }
        return String(format: "%.1f", value == 0 ? 0 : value) + "%"
    }
}
