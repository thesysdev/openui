// Chart: upstream's lib/Chart over react-components' charts. Bar, line, area
// and scatter draw on Swift Charts' axes with the marks in one Canvas
// (Chart/CartesianChart*.swift); pie and donut draw sectors with a stacked or
// side legend (Chart/PolarChart*.swift). The type is exactly upstream's six:
// openui-rs's radar and radial additions are not part of this library.
// Nothing draws (no box, no sibling margin) without rows or a category key.
import OpenUI
import SwiftUI

/// Chart's kinds, upstream's `type`.
enum OIUChartType: String, OpenUIChoice {
    case bar, line, area, pie, donut, scatter
}

/// What pie and donut slices show.
enum OIUChartFormat: String, OpenUIChoice {
    case number, percent
}

/// One row of Chart data, `Record<string, string | number>`, with its keys in
/// the order the model wrote them (Object.keys order decides the default
/// category and series, which a Swift dictionary would lose).
struct OIUChartRow: OpenUIPropValue, Equatable {
    struct Field: Equatable {
        let name: String
        let value: OpenUIValue
    }

    let fields: [Field]

    static var openUIPropType: OpenUIPropType { .record(.union([.string, .number])) }

    /// An object's fields in order. Upstream keeps any object row (JavaScript
    /// arrays are objects too, keyed by index); other rows are left out.
    init?(openUIValue value: OpenUIValue) {
        switch value.kind {
        case let .object(object):
            fields = object.entries.map { Field(name: $0.key, value: $0.value) }
        case let .array(array):
            fields = array.items.enumerated().map { Field(name: String($0.offset), value: $0.element) }
        default:
            return nil
        }
    }

    var openUIValue: OpenUIValue { .record(fields.map { ($0.name, $0.value) }) }
}

/// Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: "percent" shows each slice as a share of the total, "number" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves.
@OpenUIName("Chart")
@OpenUIComponent
struct OIUChart: View {
    var type: OIUChartType
    var data: [OIUChartRow]
    var x: String?
    var series: [String]?
    var format: OIUChartFormat?
    var stacked: Bool?
    var height: Double?

    var input: ChartInput {
        ChartInput(type: type, rows: data, x: x, series: series, format: format, stacked: stacked, height: height)
    }

    var body: some View {
        let input = input
        switch type {
        case .bar, .line, .area, .scatter:
            if let data = CartesianChartData(input) {
                CartesianPlot(data: data)
            }
        case .pie, .donut:
            if let data = PolarChartData(input) {
                PolarChart(donut: type == .donut, data: data)
            }
        }
    }
}
