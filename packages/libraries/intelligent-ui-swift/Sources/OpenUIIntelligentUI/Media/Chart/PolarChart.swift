// Pie and donut (openui-rs's PolarChart, without radar and radial): the plot
// and its legend side by side from 400 points, stacked below that. Swift
// Charts paints the sectors; openui-rs draws them with SectorPlot (iOS 18),
// so here each ring is a run of SectorMarks whose angles are the sectors'
// spans, with clear marks for the gaps.
import Charts
import SwiftUI

struct PolarChart: View {
    let donut: Bool
    let data: PolarChartData
    @State private var hidden: Set<PolarChartData.Label> = []
    @State private var showAll = false
    @State private var activeLabel: PolarChartData.Label?

    var body: some View {
        let hiddenKeys = data.liveHiddenKeys(hidden)
        let visible = data.slices.filter { !hiddenKeys.contains($0.label) }
        let total = data.visibleTotal(hiding: hiddenKeys)
        ViewThatFits(in: .horizontal) {
            layout(beside: true, visible: visible, total: total, hiddenKeys: hiddenKeys)
            layout(beside: false, visible: visible, total: total, hiddenKeys: hiddenKeys)
        }
        .clipContainer()
        .transaction {
            $0.animation = nil
            $0.disablesAnimations = true
        }
        .onChange(of: hiddenKeys) { _, current in
            if hidden != current { hidden = current }
        }
    }

    private func layout(beside: Bool, visible: [PolarChartData.Slice], total: Double,
                        hiddenKeys: Set<PolarChartData.Label>) -> some View {
        PolarChartLayout(beside: beside) {
            PolarPlot(donut: donut, data: data, visible: visible, total: total, activeLabel: $activeLabel)
            PolarChartLegend(data: data, total: total, beside: beside, hidden: hiddenKeys, showAll: $showAll,
                             activeLabel: $activeLabel) { label in
                hidden = data.toggling(label, in: hiddenKeys)
            }
        }
    }
}

private struct PolarChartLayout: Layout {
    let beside: Bool
    private let gap: CGFloat = 20

    private func panelWidth(_ width: CGFloat) -> CGFloat {
        beside ? (width - gap) / 2 : width
    }

    /// The wrapper omits height, so the plot takes the panel width up to 300
    /// points, with a 150-point minimum.
    private func plotSize(_ width: CGFloat) -> CGFloat {
        max(150, min(500, panelWidth(width), 300))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let offered = proposal.width.flatMap { $0.isFinite ? layoutPoints($0) : nil } ?? 300
        let width = max(beside ? 400 : 0, offered)
        let legend = subviews.last?.sizeThatFits(.init(width: panelWidth(width), height: nil)).height ?? 0
        let plot = plotSize(width)
        let height = beside ? max(plot, PolarChartLegend.sideHeight) : plot + gap + legend
        return CGSize(width: width, height: layoutPoints(height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let plot = subviews.first, let legend = subviews.last else { return }
        let width = panelWidth(bounds.width)
        let size = plotSize(bounds.width)
        let plotCenter = CGPoint(x: bounds.minX + width / 2, y: beside ? bounds.midY : bounds.minY + size / 2)
        plot.place(at: plotCenter, anchor: .center, proposal: .init(width: size, height: size))
        let legendY = beside ? bounds.midY : bounds.minY + size + gap
        let legendCenter = CGPoint(x: beside ? bounds.midX + (width + gap) / 2 : bounds.midX, y: legendY)
        legend.place(at: legendCenter, anchor: beside ? .center : .top, proposal: .init(width: width, height: nil))
    }
}

private struct PolarPlot: View {
    let donut: Bool
    let data: PolarChartData
    let visible: [PolarChartData.Slice]
    let total: Double
    @Binding var activeLabel: PolarChartData.Label?
    @Environment(\.locale) private var locale
    @State private var pointer: CGPoint?

    var body: some View {
        GeometryReader { bounds in
            let size = min(bounds.size.width, bounds.size.height)
            let geometry = PolarChartGeometry(donut: donut, visible: visible)
            let hit = pointer.flatMap { geometry.hit(at: $0, size: size) }
            let activeID = hit?.slice.id ?? activeLabel.flatMap { label in visible.first { $0.label == label }?.id }
            PolarSectorDrawing(geometry: geometry, size: size, activeID: activeID)
                .equatable()
                .frame(width: size, height: size)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: donut ? "Donut chart" : "Pie chart"))
                .overlay {
                    Color.clear.contentShape(Rectangle())
                        .onContinuousHover { phase in
                            if case let .active(location) = phase { pointer = location } else { pointer = nil }
                            let label = pointer.flatMap { geometry.hit(at: $0, size: size)?.slice.label }
                            if activeLabel != label { activeLabel = label }
                        }
                }
                .overlay(alignment: .topLeading) {
                    if let hit { tooltip(hit.slice) }
                }
                .clipContainer()
        }
    }

    private func tooltip(_ slice: PolarChartData.Slice) -> some View {
        PolarChartTooltip(label: slice.label.text, items: [
            .init(id: slice.id, name: slice.label.text, value: data.tooltipValue(slice, total: total, locale: locale),
                  colourIndex: slice.colourIndex),
        ])
    }
}

private struct PolarChartTooltip: View {
    struct Item: Identifiable {
        let id: Int
        let name: String
        let value: String
        let colourIndex: Int
    }

    let label: String
    let items: [Item]
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: label)
                .id(ExactText(text: label))
                .fontWeight(.semibold)
                .accessibilityAddTraits(.isHeader)
            ForEach(items) { item in
                HStack(alignment: .top, spacing: 4) {
                    RoundedRectangle(cornerRadius: 2)
                        .fill(ChartPalette.colour(item.colourIndex, in: theme))
                        .frame(width: 10, height: 10)
                        .padding(.top, 2)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: item.name).id(ExactText(text: item.name))
                        Text(verbatim: item.value)
                    }
                }
            }
        }
        .font(.caption)
        .padding(6)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 4))
        .allowsHitTesting(false)
    }
}

/// The sectors, with the active wedge drawn separately over the rest, so a
/// pointer moving within a wedge redraws only the tooltip.
private struct PolarSectorDrawing: View, Equatable {
    /// One SectorMark: a sector's span (a gap is clear and has no inset).
    struct Segment: Identifiable {
        let id: Int
        let span: Double
        let colour: Color
        let inset: CGFloat
    }

    let geometry: PolarChartGeometry
    /// The side of the plot's square frame.
    let size: CGFloat
    let activeID: PolarChartData.Slice.ID?
    @Environment(\.intelligentTheme) private var theme

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.size == rhs.size && lhs.activeID == rhs.activeID && lhs.geometry == rhs.geometry
    }

    var body: some View {
        sectors(geometry.sectors, highlight: false)
            .overlay {
                if let activeID, let active = geometry.sectors.first(where: { $0.slice.id == activeID }) {
                    sectors([active], highlight: true)
                        .offset(active.hoverOffset)
                }
            }
            .allowsHitTesting(false)
    }

    /// Consecutive marks covering the turn: each sector at its span, clear
    /// marks for the gaps before it and after the last.
    private static func segments(_ sectors: [(sector: PolarChartGeometry.Sector, colour: Color, inset: CGFloat)])
        -> [Segment] {
        var segments: [Segment] = []
        var position = 0.0
        for (sector, colour, inset) in sectors {
            if sector.start > position {
                segments.append(Segment(id: segments.count, span: sector.start - position, colour: .clear, inset: 0))
            }
            segments.append(Segment(id: segments.count, span: sector.end - sector.start, colour: colour, inset: inset))
            position = sector.end
        }
        if position < PolarChartGeometry.turn {
            segments.append(Segment(id: segments.count, span: PolarChartGeometry.turn - position, colour: .clear, inset: 0))
        }
        return segments
    }

    private func ring(_ segments: [Segment], inner: CGFloat, outer: CGFloat) -> some View {
        Chart(segments) { segment in
            SectorMark(angle: .value("Angle", segment.span), innerRadius: .fixed(inner), outerRadius: .fixed(outer),
                       angularInset: segment.inset)
                .foregroundStyle(segment.colour)
        }
        .chartLegend(.hidden)
    }

    private func sectors(_ sectors: [PolarChartGeometry.Sector], highlight: Bool) -> some View {
        let radius = PolarChartGeometry.outerRadius(size: size)
        let inset = geometry.inset(radius: radius)
        let donut = geometry.donut
        let band = donut ? radius * PolarChartGeometry.bandInner : 0
        let hole = radius * PolarChartGeometry.hole
        let track = theme.surface.color.opacity(!highlight && activeID != nil ? 0.4 : 1)
        let center = PolarChartGeometry.center(size: size)
        var bands: [(sector: PolarChartGeometry.Sector, colour: Color, inset: CGFloat)] = []
        var tracks: [(sector: PolarChartGeometry.Sector, colour: Color, inset: CGFloat)] = []
        var tapered: [(Path, Color)] = []
        for sector in sectors {
            if !highlight, sector.slice.id == activeID { continue }
            let colour = ChartPalette.polarColour(sector.slice.colourIndex, in: theme,
                                                 highlighted: highlight, dimmed: !highlight && activeID != nil)
            let sectorInset = sector.isFullCircle ? 0 : inset
            // d3 tapers a sector whose pad eats its inner arc; Swift Charts can't.
            if donut, let path = sector.collapsedPath(center: center, inner: band, outer: radius, inset: sectorInset) {
                tapered.append((path, colour))
                bands.append((sector, .clear, sectorInset))
            } else {
                bands.append((sector, colour, sectorInset))
            }
            if donut {
                if let path = sector.collapsedPath(center: center, inner: hole, outer: band, inset: sectorInset) {
                    tapered.append((path, track))
                    tracks.append((sector, .clear, sectorInset))
                } else {
                    tracks.append((sector, track, sectorInset))
                }
            }
        }
        let tips = tapered
        return ZStack {
            if donut { ring(Self.segments(tracks), inner: hole, outer: band) }
            ring(Self.segments(bands), inner: band, outer: radius)
            if !tips.isEmpty {
                Canvas { context, _ in
                    for (path, colour) in tips { context.fill(path, with: .color(colour)) }
                }
            }
        }
    }
}
