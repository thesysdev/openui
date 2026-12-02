import SwiftUI

/// A flex column: children top to bottom, `gap` apart, each offered the full width and placed at
/// the start (also for stretch and baseline), centre or end of its line.
///
/// Unlike `VStack(alignment:)` it never asks children for alignment guides: that question
/// recurses through every descendant on each layout pass, which made a chunk's layout cost
/// grow with the size of the whole page. Each child is measured once per offered width; the
/// sizes are cached and reused to place the children.
public struct OpenUIColumnLayout: Layout {
    let gap: CGFloat
    /// start, center or end; anything else places children at the start.
    let align: String

    /// A column `gap` points apart, children at `align` (start, center or end).
    public init(gap: CGFloat, align: String) { self.gap = gap; self.align = align }

    /// Child sizes per offered width (nil when the width is unspecified).
    public struct Cache {
        var sizes: [CGFloat?: [CGSize]] = [:]
    }

    public func makeCache(subviews: Subviews) -> Cache { Cache() }

    public func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

    public func sizeThatFits(proposal: ProposedViewSize, subviews all: Subviews, cache: inout Cache) -> CGSize {
        let subviews = all.boxes
        let offered = finiteWidth(proposal.width)
        let sizes = measure(subviews, width: offered, cache: &cache)
        let height = sizes.reduce(0) { $0 + $1.height } + gap * CGFloat(max(0, sizes.count - 1))
        // Like a CSS block, the column takes the width it is offered. Asked for its min-content
        // width (a zero-width proposal from a shrinking row), it answers its widest child's.
        if offered == 0 { return CGSize(width: sizes.map(\.width).max() ?? 0, height: height) }
        return CGSize(width: offered ?? sizes.map(\.width).max() ?? 0, height: height)
    }

    public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews all: Subviews, cache: inout Cache) {
        all.placeEmpty(in: bounds)
        let subviews = all.boxes
        // Placed without a width (measured at its natural size in a row), the column still
        // offers its children the width it was given, so a rule or a list fills it.
        let offered = finiteWidth(proposal.width) ?? bounds.width
        let sizes = measure(subviews, width: offered, cache: &cache)
        var y = bounds.minY
        for (subview, size) in zip(subviews, sizes) {
            let x: CGFloat
            switch align {
            case "center": x = bounds.minX + (bounds.width - size.width) / 2
            case "end": x = bounds.maxX - size.width
            default: x = bounds.minX
            }
            subview.place(at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(width: offered, height: nil))
            y += size.height + gap
        }
    }

    public func explicitAlignment(of guide: HorizontalAlignment, in bounds: CGRect, proposal: ProposedViewSize,
                           subviews: Subviews, cache: inout Cache) -> CGFloat? { nil }

    public func explicitAlignment(of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize,
                           subviews: Subviews, cache: inout Cache) -> CGFloat? { nil }

    private func measure(_ subviews: [LayoutSubview], width: CGFloat?, cache: inout Cache) -> [CGSize] {
        if let sizes = cache.sizes[width] { return sizes }
        let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
        cache.sizes[width] = sizes
        return sizes
    }
}

/// An offered width a child can use: an infinite one is treated as unspecified.
func finiteWidth(_ width: CGFloat?) -> CGFloat? {
    guard let width, width.isFinite else { return nil }
    return width
}
