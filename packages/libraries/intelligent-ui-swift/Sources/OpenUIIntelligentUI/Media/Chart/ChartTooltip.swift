// The tooltip every chart shows under the pointer: a card with the hovered label and one row per
// value. A plot publishes what to show and where as a preference; the chart's root places the
// card beside the pointer, on the other side when it would not fit, and keeps it inside the chart.
import SwiftUI

struct ChartTooltipContent: Equatable {
    struct Item: Equatable, Identifiable {
        let id: Int
        let name: String
        let value: String
        let colourIndex: Int
    }

    let label: String
    let items: [Item]
}

/// What a plot is showing a tooltip for, and the pointer's place in that plot.
struct ChartTooltipTarget {
    let content: ChartTooltipContent
    let pointer: Anchor<CGPoint>
}

struct ChartTooltipKey: PreferenceKey {
    static let defaultValue: ChartTooltipTarget? = nil
    static func reduce(value: inout ChartTooltipTarget?, nextValue: () -> ChartTooltipTarget?) {
        value = nextValue() ?? value
    }
}

extension View {
    /// Publishes the tooltip for a pointer at `pointer` (in this view's coordinates), or none.
    func chartTooltip(_ content: ChartTooltipContent?, at pointer: CGPoint?) -> some View {
        anchorPreference(key: ChartTooltipKey.self, value: .point(pointer ?? .zero)) { anchor in
            guard let content, pointer != nil else { return nil }
            return ChartTooltipTarget(content: content, pointer: anchor)
        }
    }

    /// Draws the tooltip a plot inside this view published, over this view.
    func chartTooltipHost() -> some View {
        overlayPreferenceValue(ChartTooltipKey.self) { target in
            if let target {
                GeometryReader { bounds in
                    ChartTooltipPlacement(pointer: bounds[target.pointer]) {
                        ChartTooltipCard(content: target.content)
                    }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
    }
}

/// Places its one subview to the right of the pointer with its top at the pointer, to the left
/// when the right has no room, and never closer than `margin` to an edge.
struct ChartTooltipPlacement: Layout {
    let pointer: CGPoint
    var gap: CGFloat = 20
    var margin: CGFloat = 8
    var widths: ClosedRange<CGFloat> = 128...240

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let card = subviews.first else { return }
        let width = width(fitting: card.sizeThatFits(.unspecified).width, in: bounds.width)
        let height = card.sizeThatFits(ProposedViewSize(width: width, height: nil)).height
        let origin = origin(of: CGSize(width: width, height: height), in: bounds.size)
        card.place(at: CGPoint(x: bounds.minX + origin.x, y: bounds.minY + origin.y), anchor: .topLeading,
                   proposal: ProposedViewSize(width: width, height: height))
    }

    /// The card's width: what it asks for, within `widths` and the room between the margins.
    func width(fitting ideal: CGFloat, in room: CGFloat) -> CGFloat {
        min(max(0, room - 2 * margin), max(widths.lowerBound, min(widths.upperBound, ideal)))
    }

    /// Where a card of `size` goes in a chart of `bounds`.
    func origin(of size: CGSize, in bounds: CGSize) -> CGPoint {
        var x = pointer.x + gap
        if x + size.width > bounds.width - margin { x = pointer.x - gap - size.width }
        x = max(margin, min(bounds.width - margin - size.width, x))
        return CGPoint(x: x, y: max(margin, min(bounds.height - margin - size.height, pointer.y)))
    }
}

struct ChartTooltipCard: View {
    let content: ChartTooltipContent
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.colorScheme) private var scheme

    /// Past ten values the card shows the first five and counts the rest.
    private var shown: ArraySlice<ChartTooltipContent.Item> {
        content.items.count > 10 ? content.items.prefix(5) : content.items[...]
    }

    var body: some View {
        let shown = shown
        // One or two values sit under their names; more sit beside them, right aligned.
        let stacked = content.items.count <= 2
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: content.label)
                .id(ExactText(text: content.label))
                .accessibilityAddTraits(.isHeader)
            rule
            ForEach(shown) { item in
                HStack(alignment: stacked ? .top : .center, spacing: 6) {
                    RoundedRectangle(cornerRadius: 2)
                        .fill(ChartPalette.colour(item.colourIndex, in: theme))
                        .frame(width: 10, height: 10)
                        .padding(.top, stacked ? 2 : 0)
                    if stacked {
                        VStack(alignment: .leading, spacing: 4) {
                            name(item)
                            value(item)
                        }
                    } else {
                        name(item)
                        Spacer(minLength: 8)
                        value(item)
                    }
                }
                if item.id != shown.last?.id { rule }
            }
            if shown.count < content.items.count {
                rule
                Text(verbatim: "\(content.items.count - shown.count) more")
            }
        }
        .font(.system(size: 12, design: theme.font))
        .foregroundStyle(theme.ink.color)
        .padding(6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(surface, in: RoundedRectangle(cornerRadius: 10))
        .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(theme.border.color, lineWidth: 1) }
        .shadow(color: .black.opacity(scheme == .dark ? 0.3 : 0.08), radius: 4, y: 2)
    }

    /// The card stands a step off the page: near white in light mode, a lifted grey in dark.
    private var surface: Color {
        scheme == .dark ? Color(white: 0.13) : Color(white: 0.99)
    }

    private var rule: some View {
        Rectangle().fill(theme.border.color).frame(height: 1)
    }

    private func name(_ item: ChartTooltipContent.Item) -> some View {
        Text(verbatim: item.name).id(ExactText(text: item.name))
            .foregroundStyle(theme.muted.color)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func value(_ item: ChartTooltipContent.Item) -> some View {
        Text(verbatim: item.value).monospacedDigit().lineLimit(1)
    }
}
