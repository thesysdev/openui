// What the pointer shows on a bar, line, area or scatter plot: the band behind a category's
// bars, the dashed line and dots on its curves, the scatter point under it, and the tooltip.
// A category is picked by where the pointer is along the x axis; a scatter point by distance,
// with the first series winning a tie.
import Charts
import SwiftUI

extension CartesianChartData {
    func scatterHit(at pointer: CGPoint, visible: Visibility,
                    position: (Double, Double) -> CGPoint?) -> (row: Row, series: Series)? {
        var nearest: (row: Row, series: Series)?
        var distance = CGFloat.infinity
        for row in rows where row.x.isFinite {
            func offer(_ series: Series, _ y: Double) {
                guard let point = position(row.x, y) else { return }
                let delta = hypot(point.x - pointer.x, point.y - pointer.y)
                guard delta <= 30 else { return }
                let earlier = nearest.map { series.id < $0.series.id } ?? true
                if delta < distance || (delta == distance && earlier) {
                    distance = delta
                    nearest = (row, series)
                }
            }
            if let missing = visible.firstMissing(in: row) { offer(missing, 0) }
            for cell in row.cells where visible.ranks[cell.series.id] != nil {
                offer(cell.series, cell.value)
            }
        }
        return nearest
    }

    /// A scatter point's tooltip: its series, then its two coordinates.
    func scatterTooltip(row: Row, series: Series, locale: Locale) -> ChartTooltipContent {
        let colour = colourIndex(forSeriesIndex: series.lastIndex)
        return ChartTooltipContent(label: name(forSeriesID: series.id) ?? "", items: [
            .init(id: 0, name: "X", value: ChartNumber.tooltip(row.x, locale: locale), colourIndex: colour),
            .init(id: 1, name: "Y", value: ChartNumber.tooltip(row.values[series.id, default: 0], locale: locale),
                  colourIndex: colour),
        ])
    }

    /// A category's tooltip: its label, then each visible series' value in the row at that place.
    func categoryTooltip(index: Int, visible: Visibility, locale: Locale) -> ChartTooltipContent? {
        guard index >= 0, let row = rows.dropFirst(index).first else { return nil }
        return ChartTooltipContent(label: row.label, items: visible.first.map { series in
            .init(id: series.id, name: name(forSeriesID: series.id) ?? "",
                  value: ChartNumber.tooltip(row.values[series.id, default: 0], locale: locale),
                  colourIndex: colourIndex(forSeriesIndex: series.lastIndex))
        })
    }
}

struct ChartHover: View {
    enum Hit {
        case category(Int)
        case point(row: CartesianChartData.Row, series: CartesianChartData.Series)
    }

    let source: CartesianMarks.Source
    let scale: CartesianMarks.Scale
    let theme: IntelligentTheme
    @Environment(\.locale) private var locale
    @Environment(\.colorScheme) private var scheme
    @State private var pointer: CGPoint?

    private var data: CartesianChartData { source.data }

    var body: some View {
        let hit = pointer.flatMap { hit(at: $0) }
        ZStack {
            Group {
                if let hit, data.kind == .bar {
                    Canvas { context, _ in drawBand(hit, in: context) }
                }
                CartesianMarks(source: source, scale: scale, theme: theme, emphasised: emphasised(hit))
                    .equatable()
                if let hit, data.kind != .bar {
                    Canvas { context, _ in drawFocus(hit, in: context) }
                }
            }
            .allowsHitTesting(false)
            .clipContainer()
            Color.clear.contentShape(Rectangle())
                .onContinuousHover { phase in
                    if case let .active(point) = phase {
                        pointer = point
                    } else {
                        pointer = nil
                    }
                }
                #if os(iOS)
                // No pointer on a touch screen: a tap shows the tooltip there, a tap on it again hides it.
                .onTapGesture { point in
                    if let pointer, hypot(pointer.x - point.x, pointer.y - point.y) < 16 {
                        self.pointer = nil
                    } else {
                        pointer = point
                    }
                }
                #endif
        }
        .chartTooltip(hit.flatMap(tooltip), at: pointer)
    }

    private func emphasised(_ hit: Hit?) -> Int? {
        if case let .point(_, series) = hit { return series.id }
        return nil
    }

    private func hit(at point: CGPoint) -> Hit? {
        guard let map = scale.map, map.dx != 0, map.dy != 0 else { return nil }
        if data.kind == .scatter {
            return data.scatterHit(at: point, visible: source.visible) { x, y in
                let coordinates = data.scatterCoordinates(x: x, y: y)
                return map.point(CGPoint(x: coordinates.x, y: coordinates.y))
            }.map { .point(row: $0.row, series: $0.series) }
        }
        // Bars answer anywhere in their category; a curve's nearest point wins, the earlier on a tie.
        let index = (point.x - map.origin.x) / map.dx
        let nearest = data.kind == .bar ? floor(index + 0.5) : ceil(index - 0.5)
        guard let category = Int(exactly: nearest) else { return nil }
        return .category(max(0, min(data.categories.count - 1, category)))
    }

    private func tooltip(_ hit: Hit) -> ChartTooltipContent? {
        switch hit {
        case let .category(index): data.categoryTooltip(index: index, visible: source.visible, locale: locale)
        case let .point(row, series): data.scatterTooltip(row: row, series: series, locale: locale)
        }
    }

    /// The plot's top and bottom in the drawing.
    private func extent(_ map: CartesianMarks.Map) -> (top: CGFloat, bottom: CGFloat)? {
        let domain = source.visible.yMagnitude.domain
        guard let low = domain.first, let high = domain.last else { return nil }
        let a = map.y(low), b = map.y(high)
        return (min(a, b), max(a, b))
    }

    /// A soft band behind the hovered category's bars.
    private func drawBand(_ hit: Hit, in context: GraphicsContext) {
        guard case let .category(index) = hit, let map = scale.map, let extent = extent(map) else { return }
        let rect = CGRect(x: map.x(Double(index)) - map.band / 2, y: extent.top, width: map.band,
                          height: extent.bottom - extent.top)
        context.fill(Path(roundedRect: rect, cornerRadius: 4), with: .color(theme.ink.color.opacity(0.04)))
    }

    /// A dashed line through the hovered category with a dot on each curve, or the scatter point enlarged.
    private func drawFocus(_ hit: Hit, in context: GraphicsContext) {
        guard let map = scale.map else { return }
        switch hit {
        case let .point(row, series):
            let coordinates = data.scatterCoordinates(x: row.x, y: row.values[series.id, default: 0])
            let center = map.point(CGPoint(x: coordinates.x, y: coordinates.y))
            let radius = CartesianMarks.dotRadius * 1.5
            let colour = ChartPalette.colour(data.colourIndex(forSeriesIndex: series.lastIndex), in: theme)
            context.fill(Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: 2 * radius,
                                                height: 2 * radius)), with: .color(colour))
        case let .category(index):
            guard let extent = extent(map) else { return }
            let x = map.x(Double(index))
            var line = Path()
            line.move(to: CGPoint(x: x, y: extent.top))
            line.addLine(to: CGPoint(x: x, y: extent.bottom))
            context.stroke(line, with: .color(theme.border.color), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
            let ring = scheme == .dark ? Color(white: 0.13) : Color(white: 0.99)
            let lone = data.categories.count == 1 ? source.lonePoints : []
            for series in source.visible.last {
                guard let value = source.geometry.curveValue(series: series.id, category: Double(index))
                    ?? lone.first(where: { $0.series.id == series.id })?.value else { continue }
                let center = CGPoint(x: x, y: map.y(value))
                let outer = Path(ellipseIn: CGRect(x: center.x - 4, y: center.y - 4, width: 8, height: 8))
                context.fill(outer, with: .color(ring))
                context.stroke(outer, with: .color(theme.border.color), lineWidth: 1)
                context.fill(Path(ellipseIn: CGRect(x: center.x - 2, y: center.y - 2, width: 4, height: 4)),
                             with: .color(ChartPalette.colour(data.colourIndex(forSeriesIndex: series.lastIndex), in: theme)))
            }
        }
    }
}
