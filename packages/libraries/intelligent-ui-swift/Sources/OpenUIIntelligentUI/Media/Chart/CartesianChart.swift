// Bar, line, area and scatter. Swift Charts lays out the axes, the dashed grid and the
// categorical plot's scrolling; one Canvas paints the bars, curves and dots from
// CartesianChartGeometry, and ChartHover adds what the pointer shows.
import Charts
import SwiftUI

struct CartesianPlot: View {
    let data: CartesianChartData
    @Environment(\.intelligentTheme) private var theme
    @State private var hidden: Set<CartesianChartData.Name> = []
    @State private var firstVisibleCategory = -0.5
    /// Where the plot was last tapped on a touch screen, as chart values (x, y); nil with no tooltip.
    @State private var tap: CGPoint?

    var body: some View {
        let visible = data.visibility(hiding: hidden)
        let geometry = CartesianChartGeometry(data: data, visible: visible)
        let marks = CartesianMarks.Source(data: data, geometry: geometry, visible: visible)
        CartesianChartLayout(explicitHeight: data.explicitHeight) {
            drawing(marks)
        } legend: {
            if !data.legendKeys.isEmpty {
                legend(visibleCount: visible.first.count)
            }
        }
        .onChange(of: data.legendKeys) {
            let kept = data.liveHiddenKeys(hidden)
            if kept.count != hidden.count { hidden = kept }
        }
    }

    /// The room a scatter plot keeps between its edge and the first and last values.
    private static var scatterEdge: CGFloat { 6 }
    /// The room above the plot for the upper half of the top tick's label. It is part of the
    /// chart, so a scrolling chart (which clips to its own frame) does not cut the label.
    private static var topRoom: CGFloat { 10 }
    /// The width a category takes before the plot scrolls.
    static var categoryWidth: CGFloat { 72 }
    /// One tick for about every 40 points of plot height.
    private static var tickSpacing: CGFloat { 40 }
    /// The box of a number under a scatter plot's x axis.
    private static var numberLabelWidth: CGFloat { 44 }
    /// One tick for about every 60 points of a scatter plot's width.
    private static var numberTickSpacing: CGFloat { 60 }

    @ViewBuilder
    private func drawing(_ marks: CartesianMarks.Source) -> some View {
        if data.kind == .scatter && data.legendKeys.isEmpty {
            Text(verbatim: "No data available")
                .font(.system(size: 12, design: theme.font))
                .foregroundStyle(theme.muted.color)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if data.kind == .scatter {
            GeometryReader { bounds in
                // As many ticks as have room: the y labels take about 36 points beside the
                // plot and the x labels about 24 under it.
                let width = layoutPoints(bounds.size.width) - 36
                let height = layoutPoints(bounds.size.height) - Self.topRoom - 24
                // A point on the first or last value of an axis keeps its whole marker inside the plot.
                plot(marks, categories: [], labelWidth: 0,
                     xTicks: data.xMagnitude.ticks(count: max(2, Int(width / Self.numberTickSpacing))),
                     yTicks: marks.visible.yMagnitude.ticks(count: max(2, Int(height / Self.tickSpacing))),
                     edge: Self.scatterEdge)
                    .chartXScale(domain: .automatic(includesZero: false, dataType: Double.self) {
                        $0 = data.xMagnitude.domain
                    }, range: .plotDimension(padding: Self.scatterEdge))
            }
        } else {
            GeometryReader { bounds in
                let count = max(1, Int(layoutPoints(bounds.size.width) / Self.categoryWidth))
                let last = max(1, data.categories.count)
                let first = Int(exactly: firstVisibleCategory.rounded(.down)) ?? 0
                let start = min(last, max(0, first))
                let end = start + min(last - start, count + 2)
                // The x labels take about 24 points under the plot.
                let plotHeight = layoutPoints(bounds.size.height) - Self.topRoom - 24
                let yTicks = marks.visible.yMagnitude.ticks(count: max(2, Int(plotHeight / Self.tickSpacing)))
                // A label has its category's width, less the y labels' share and a gap.
                let labelWidth = max(24, (layoutPoints(bounds.size.width) - 36) / CGFloat(min(count, last)) - 6)
                // Bars keep half a category clear at each end. A line or area that fits without
                // scrolling runs nearer the plot's edges: half of one category's default width.
                let spare = layoutPoints(bounds.size.width) - 36 - Self.categoryWidth
                let fits = data.kind != .bar && last > 1 && last <= count && spare > 0
                let margin = fits ? min(0.5, Double(Self.categoryWidth / 2 * CGFloat(last - 1) / spare)) : 0.5
                plot(marks, categories: (start..<end).map(Double.init), labelWidth: labelWidth, yTicks: yTicks)
                    .chartXScale(domain: -margin...(Double(last) - 1 + margin))
                    .modifier(CartesianChartViewport(categoryCount: data.categories.count))
                    .chartScrollPosition(x: $firstVisibleCategory)
                    // A new chart when the labels on the axis change. Swift Charts keeps each tick's
                    // label box, so another label arriving at a tick (rows swapped, removed or
                    // moved) was placed for the old one. The scroll position is this view's own.
                    #if os(iOS)
                    // On a touch screen the key is every category's label, not the visible
                    // window's: a window that moves while scrolling would make a new chart
                    // mid-drag and end the drag.
                    .id((0..<last).map { ExactText(text: data.row(forCategory: $0)?.label ?? "") })
                    #else
                    .id((start..<end).map { ExactText(text: data.row(forCategory: $0)?.label ?? "") })
                    #endif
            }
        }
    }

    private func colour(_ index: Int) -> Color {
        ChartPalette.colour(data.colourIndex(forSeriesIndex: index), in: theme)
    }

    @ViewBuilder
    private func legend(visibleCount: Int) -> some View {
        Group {
            if data.legendKeys.count <= 6 {
                FlexLayout(row: true, align: .center, justify: .center, wrap: true, gap: 12, inset: 0,
                           em: 12, acceptsHeight: false, definiteHeight: false) {
                    legendButtons(visibleCount: visibleCount)
                }
                .fixedSize(horizontal: false, vertical: true)
            } else {
                OIUScrollView(.horizontal) {
                    LazyHStack(spacing: 12) {
                        legendButtons(visibleCount: visibleCount)
                    }
                }
                .scrollIndicators(.hidden)
                .frame(height: 16)
            }
        }
        .padding(.top, 12)
    }

    private func legendButtons(visibleCount: Int) -> some View {
        ForEach(data.legendKeys.indices, id: \.self) { index in
            let key = data.legendKeys.dropFirst(index).first ?? .init("")
            Button {
                if hidden.contains(key) {
                    hidden.remove(key)
                } else if visibleCount > 1 {
                    hidden.insert(key)
                }
            } label: {
                HStack(spacing: 6) {
                    RoundedRectangle(cornerRadius: 2).fill(colour(data.seriesByKey[key]?.lastIndex ?? index))
                        .frame(width: 10, height: 10)
                    Text(verbatim: key.text).id(ExactText(text: key.text))
                }
                .font(.system(size: 12, design: theme.font))
                .foregroundStyle(theme.ink.color)
                .opacity(hidden.contains(key) ? 0.45 : 1)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: hidden.contains(key) ? "Show " + key.text : "Hide " + key.text))
        }
    }

    private var gridColour: Color { theme.border.color }
    private var dashed: StrokeStyle { StrokeStyle(lineWidth: 1, dash: [3, 3]) }

    private func axisText(_ text: String) -> Text {
        Text(verbatim: text)
            .font(.system(size: 12, design: theme.font))
            .foregroundStyle(theme.muted.color)
    }

    // Swift Charts supplies the scales, axes and scroll interaction. Canvas
    // takes the compressed geometry without constructing a view per mark.
    private func plot(_ marks: CartesianMarks.Source, categories: [Double], labelWidth: CGFloat,
                      xTicks: [CartesianChartData.Magnitude.Tick] = [],
                      yTicks: [CartesianChartData.Magnitude.Tick], edge: CGFloat = 0) -> some View {
        let yMagnitude = marks.visible.yMagnitude
        // The grid line at zero is solid when the plot has values on both sides of it.
        let crossesZero = (yMagnitude.domain.first ?? 0) < yMagnitude.transform.position(0)
        return Chart {
            RuleMark(y: .value(data.category, 0.0)).foregroundStyle(.clear)
            if data.kind == .scatter {
                RuleMark(x: .value(data.category, 0.0)).foregroundStyle(.clear)
            }
        }
        .chartYScale(domain: .automatic(includesZero: false, dataType: Double.self) { $0 = yMagnitude.domain },
                     range: .plotDimension(startPadding: edge, endPadding: max(edge, Self.topRoom)))
        .chartLegend(.hidden)
        #if os(iOS)
        // No pointer on a touch screen: a tap shows the tooltip there, a tap on it again hides it.
        // The gesture is the chart's own, so a drag still scrolls a chart with many categories.
        .chartGesture { proxy in
            // Kept in chart values, not points: the gesture's location is in the scrolled plot's
            // space, which moves under the viewport when the chart scrolls.
            SpatialTapGesture().onEnded { value in
                if let tap, let x = proxy.position(forX: Double(tap.x)), let y = proxy.position(forY: Double(tap.y)),
                   hypot(x - value.location.x, y - value.location.y) < 16 {
                    self.tap = nil
                } else if let x: Double = proxy.value(atX: value.location.x),
                          let y: Double = proxy.value(atY: value.location.y) {
                    tap = CGPoint(x: x, y: y)
                }
            }
        }
        #endif
        .chartOverlay { proxy in
            GeometryReader { bounds in
                if let anchor = proxy.plotFrame {
                    let plot = bounds[anchor]
                    let viewport = proxy.plotContainerFrame.map { bounds[$0] } ?? plot
                    // This closure runs again on every update around the chart (each streamed
                    // chunk); the marks redraw only when the data or the scales changed.
                    ChartHover(source: marks, scale: CartesianMarks.Scale(proxy: proxy,
                        offset: CGPoint(x: plot.minX - viewport.minX, y: plot.minY - viewport.minY)), theme: theme,
                        tap: tap.flatMap { tap in
                            proxy.position(forX: Double(tap.x)).flatMap { x in
                                proxy.position(forY: Double(tap.y)).map { y in
                                    CGPoint(x: x + plot.minX - viewport.minX, y: y + plot.minY - viewport.minY)
                                }
                            }
                        })
                        .frame(width: layoutPoints(viewport.width), height: layoutPoints(viewport.height))
                        .position(x: viewport.midX, y: viewport.midY)
                }
            }
        }
        .chartXAxis {
            if data.kind == .scatter {
                AxisMarks(values: xTicks.map(\.position)) { tick in
                    AxisGridLine(stroke: dashed).foregroundStyle(gridColour)
                    AxisValueLabel(verticalSpacing: 8) {
                        // The last number ends at its tick, so it stays inside the chart.
                        let edge: Alignment = tick.index == xTicks.count - 1 ? .trailing : .center
                        axisText(ChartNumber.axis(xTicks.dropFirst(tick.index).first?.value ?? 0))
                            .lineLimit(1)
                            .frame(width: Self.numberLabelWidth, alignment: edge)
                            .frame(width: 1, alignment: edge)
                    }
                }
            } else {
                AxisMarks(values: categories) { tick in
                    if let index = tick.as(Double.self).flatMap(Int.init(exactly:)),
                       let row = data.row(forCategory: index) {
                        // In the category's width: a long label wraps to a second line and then
                        // truncates, and never runs into its neighbour. Swift Charts starts a
                        // label's box at its tick and drops a label whose box leaves the plot, so
                        // the box is one point wide and the text is centred over it.
                        AxisValueLabel(verticalSpacing: 8) {
                            axisText(row.label).id(ExactText(text: row.label))
                                // A word wider than the box would break in its middle: one
                                // line, cut with an ellipsis, reads better.
                                .lineLimit(CategoryLabel.wordsFit(row.label, in: labelWidth) ? 2 : 1)
                                .multilineTextAlignment(.center)
                                .frame(width: labelWidth, alignment: .top)
                                .frame(width: 1, alignment: .top)
                        }
                    }
                }
            }
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: yTicks.map(\.position)) { tick in
                let value = yTicks.dropFirst(tick.index).first?.value ?? 0
                AxisGridLine(stroke: crossesZero && value == 0 ? StrokeStyle(lineWidth: 1) : dashed)
                    .foregroundStyle(gridColour)
                AxisValueLabel(horizontalSpacing: 8) { axisText(ChartNumber.axis(value)) }
            }
        }
    }
}

/// The bars, curves and dots in one Canvas, drawn from the chart's geometry through the
/// plot's linear scales. Equatable by the geometry it was made from and the scales, so an
/// update that changes neither leaves the drawing alone.
struct CartesianMarks: View, Equatable {
    /// One body's data and geometry, compared by identity.
    final class Source: Sendable {
        let data: CartesianChartData
        let geometry: CartesianChartGeometry
        let visible: CartesianChartData.Visibility
        init(data: CartesianChartData, geometry: CartesianChartGeometry, visible: CartesianChartData.Visibility) {
            self.data = data
            self.geometry = geometry
            self.visible = visible
        }
    }

    /// Where model 0 and 1 fall on each axis, in the plot's coordinates, and the plot's offset in
    /// the drawing. Swift Charts' numeric scales here are linear.
    struct Scale: Equatable {
        var x0: CGFloat?, x1: CGFloat?, y0: CGFloat?, y1: CGFloat?
        var offset: CGPoint

        init(proxy: ChartProxy, offset: CGPoint) {
            x0 = proxy.position(forX: 0.0)
            x1 = proxy.position(forX: 1.0)
            y0 = proxy.position(forY: 0.0)
            y1 = proxy.position(forY: 1.0)
            self.offset = offset
        }

        /// The drawing's linear map from chart coordinates, or nil before the chart has scales.
        var map: Map? {
            guard let x0, let x1, let y0, let y1 else { return nil }
            return Map(origin: CGPoint(x: x0 + offset.x, y: y0 + offset.y), dx: x1 - x0, dy: y1 - y0)
        }
    }

    struct Map {
        let origin: CGPoint
        let dx: CGFloat
        let dy: CGFloat

        func x(_ model: Double) -> CGFloat { origin.x + model * dx }
        func y(_ model: Double) -> CGFloat { origin.y + model * dy }
        func point(_ model: CGPoint) -> CGPoint { CGPoint(x: x(model.x), y: y(model.y)) }
        /// The width of one category.
        var step: CGFloat { abs(dx) }
        /// The part of a category its bars share; the rest is the gap between categories.
        var band: CGFloat { step * 0.8 }
    }

    /// A bar is at most this wide, however much room its category has.
    static var barWidth: CGFloat { 16 }
    static var dotRadius: CGFloat { 4 }

    let source: Source
    let scale: Scale
    let theme: IntelligentTheme
    /// The scatter series under the pointer: the other series fade while it is set.
    var emphasised: Int?

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.source === rhs.source && lhs.scale == rhs.scale && lhs.theme == rhs.theme && lhs.emphasised == rhs.emphasised
    }

    private var data: CartesianChartData { source.data }

    private func colour(_ index: Int) -> Color {
        ChartPalette.colour(data.colourIndex(forSeriesIndex: index), in: theme)
    }

    var body: some View {
        Canvas { context, _ in draw(in: context) }
    }

    private func draw(in context: GraphicsContext) {
        guard let map = scale.map else { return }
        switch data.kind {
        case .scatter: drawDots(in: context, map)
        case .bar: drawBars(in: context, map)
        case .line, .area: drawCurves(in: context, map)
        }
    }

    private func drawDots(in context: GraphicsContext, _ map: Map) {
        let radius = Self.dotRadius
        for dot in source.geometry.dots {
            let coordinates = data.scatterCoordinates(x: dot.point.x, y: dot.point.y)
            let center = map.point(CGPoint(x: coordinates.x, y: coordinates.y))
            guard center.x.isFinite, center.y.isFinite else { continue }
            let rect = CGRect(x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius)
            let faded = emphasised.map { $0 != dot.series.id } ?? false
            context.fill(Path(ellipseIn: rect), with: .color(colour(dot.series.lastIndex).opacity(faded ? 0.3 : 1)))
        }
    }

    private func drawBars(in context: GraphicsContext, _ map: Map) {
        // Grouped bars share the band, a sliver apart; a stack has the band to itself.
        let groups = data.stacked ? 1 : max(1, source.visible.last.count)
        let slot = map.band / (CGFloat(groups) + 0.05)
        let width = min(Self.barWidth, slot * 0.95)
        let sheen = Color.white.opacity(0.3)
        for bar in source.geometry.bars {
            let shift = (CGFloat(bar.rank) - CGFloat(groups - 1) / 2) * slot
            let center = map.x(bar.category) + (data.stacked ? 0 : shift)
            let start = map.y(bar.start), end = map.y(bar.end)
            let rect = CGRect(x: center - width / 2, y: min(start, end), width: width, height: abs(end - start))
            guard rect.height.isFinite, rect.minX.isFinite else { continue }
            // The free end is rounded; a bar too short or thin for the curve stays square.
            let radius = bar.capped && rect.height >= 7 && width >= 2 ? min(4, width / 2, rect.height / 2) : 0
            let down = max(bar.start, bar.end) <= 0 && min(bar.start, bar.end) < 0
            let radii = down
                ? RectangleCornerRadii(bottomLeading: radius, bottomTrailing: radius)
                : RectangleCornerRadii(topLeading: radius, topTrailing: radius)
            context.fill(Path(roundedRect: rect, cornerRadii: radii, style: .circular), with: .color(colour(bar.colour)))
            // A faint line down the middle of a bar with room for it.
            if rect.height >= 8, width >= 3 {
                var line = Path()
                line.move(to: CGPoint(x: rect.midX, y: rect.minY + 6))
                line.addLine(to: CGPoint(x: rect.midX, y: rect.maxY - 6))
                context.stroke(line, with: .color(sheen), style: StrokeStyle(lineWidth: 1, lineCap: .round))
            }
        }
    }

    private func drawCurves(in context: GraphicsContext, _ map: Map) {
        for series in source.visible.last {
            let color = colour(series.lastIndex)
            guard let edges = source.geometry.curves[series.id] else { continue }
            var fill = Path(), stroke = Path()
            var previousPoint: CGPoint?
            for edge in edges {
                let upper = edge.stroke
                let left = map.point(upper.left), right = map.point(upper.right)
                let firstControl = map.point(upper.control1), secondControl = map.point(upper.control2)
                if let lower = edge.baseline {
                    fill.move(to: left)
                    fill.addCurve(to: right, control1: firstControl, control2: secondControl)
                    fill.addLine(to: map.point(lower.right))
                    fill.addCurve(to: map.point(lower.left), control1: map.point(lower.control2), control2: map.point(lower.control1))
                    fill.closeSubpath()
                }
                if previousPoint != left { stroke.move(to: left) }
                stroke.addCurve(to: right, control1: firstControl, control2: secondControl)
                previousPoint = right
            }
            if !fill.isEmpty {
                // The area fades from the series colour under its line to nothing at its foot.
                let box = fill.boundingRect
                let gradient = Gradient(stops: [.init(color: color.opacity(0.6), location: 0.05),
                                                .init(color: color.opacity(0), location: 0.95)])
                context.fill(fill, with: .linearGradient(gradient, startPoint: CGPoint(x: box.midX, y: box.minY),
                                                         endPoint: CGPoint(x: box.midX, y: box.maxY)))
            }
            context.stroke(stroke, with: .color(color), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        // One category has no curve to draw: each series is a dot at its value.
        if data.categories.count == 1 {
            for (series, value) in source.lonePoints {
                let center = map.point(CGPoint(x: 0, y: value))
                guard center.y.isFinite else { continue }
                context.fill(Path(ellipseIn: CGRect(x: center.x - 3, y: center.y - 3, width: 6, height: 6)),
                             with: .color(colour(series.lastIndex)))
            }
        }
    }
}

extension CartesianMarks.Source {
    /// Each visible series' value at the only category, in chart coordinates (running totals when stacked).
    var lonePoints: [(series: CartesianChartData.Series, value: Double)] {
        guard let row = data.rows.first else { return [] }
        let transform = visible.yMagnitude.transform
        var total = 0.0
        return visible.last.map { series in
            let value = transform.position(row.values[series.id] ?? 0)
            total = data.stacked ? total + value : value
            return (series, total)
        }
    }
}

struct CartesianChartLayout<Drawing: View, Legend: View>: View {
    let explicitHeight: CGFloat?
    @ViewBuilder let drawing: Drawing
    @ViewBuilder let legend: Legend

    var body: some View {
        VStack(spacing: 0) {
            drawing.frame(height: explicitHeight == nil ? 296 : nil)
            legend
        }
        .frame(height: explicitHeight, alignment: .top)
        .clipContainer()
        .chartTooltipHost()
        .transaction {
            $0.animation = nil
            $0.disablesAnimations = true
        }
    }
}

// Each category takes 72 points by default. Swift Charts
// owns the horizontal scroll interaction and keeps the numeric axis in place.
struct CartesianChartViewport: ViewModifier {
    let categoryCount: Int

    func body(content: Content) -> some View {
        GeometryReader { bounds in
            let count = max(1, Int(layoutPoints(bounds.size.width) / CartesianPlot.categoryWidth))
            if categoryCount > count {
                content.chartScrollableAxes(.horizontal)
                    .chartXVisibleDomain(length: count)
                    .clipContainer()
            } else {
                content
            }
        }
    }
}

/// A category's label under the plot, in the 12-point system font.
enum CategoryLabel {
    /// Whether every word of `label` fits in `width`, so wrapping breaks only between words.
    static func wordsFit(_ label: String, in width: CGFloat) -> Bool {
        guard let font = CTFontCreateUIFontForLanguage(.system, 12, nil) else { return true }
        let key = NSAttributedString.Key(kCTFontAttributeName as String)
        return label.split(whereSeparator: \.isWhitespace).allSatisfy { word in
            let line = CTLineCreateWithAttributedString(NSAttributedString(string: String(word), attributes: [key: font]))
            return CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)) <= width
        }
    }
}
