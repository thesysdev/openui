import SwiftUI

/// Marks a child that grows to share a row's free space (CSS `flex: 1`, as react-ui's Card).
public struct OpenUIFlexGrow: LayoutValueKey {
    public static let defaultValue = false
}

/// Marks a growing child with CSS `min-width: 0` (react-ui's genui Card sets `flex: 1; min-width: 0`):
/// while the row's other items fit, it takes its share of the free space even when that is less
/// than its content's min-content width (the content then wraps, scrolls or overflows inside it,
/// as in the browser). A row whose other items alone overflow still floors it at its min-content
/// width, so it is never laid out at zero and drawn over its neighbour.
public struct OpenUIZeroMinWidth: LayoutValueKey {
    public static let defaultValue = false
}

/// Marks a child that keeps its natural width when a row overflows (a Tag): only the other items
/// shrink. It is still never wider than the row.
public struct OpenUIKeepsWidth: LayoutValueKey {
    public static let defaultValue = false
}

/// Marks a component view that draws no box (`OpenUIEmpty`): flex rows and columns skip it, so it
/// takes no gap (react-ui renders nothing).
struct NoBox: LayoutValueKey {
    static let defaultValue = false
}

extension LayoutSubviews {
    /// The children that draw a box (`OpenUIEmpty` ones left out).
    var boxes: [LayoutSubview] { filter { !$0[NoBox.self] } }

    /// Places the no-box children at the origin with no size.
    func placeEmpty(in bounds: CGRect) {
        for subview in self where subview[NoBox.self] {
            subview.place(at: bounds.origin, anchor: .topLeading, proposal: .zero)
        }
    }
}

/// A flex row: items at their natural width, optionally wrapping onto new lines, with the free
/// space of each line distributed by `justify` (or given to growing items). Like a CSS block,
/// it takes the width it is offered.
///
/// The lines are computed once per offered width and cached; placing reuses them. An item is
/// measured at its natural size, and again at a width only when its line changed that width.
public struct OpenUIFlowLayout: Layout {
    let gap: CGFloat
    let justify: String
    let align: String
    let wrap: Bool

    /// A row `gap` points apart; `justify` (start, center, end, between, around, evenly) shares
    /// each line's free space, `align` (start, center, end, stretch, baseline) places items in
    /// their line, `wrap` starts new lines.
    public init(gap: CGFloat, justify: String, align: String, wrap: Bool) {
        self.gap = gap; self.justify = justify; self.align = align; self.wrap = wrap
    }

    public struct Item {
        let index: Int
        var width: CGFloat
        var height: CGFloat
        let grows: Bool
        /// The proposal the item was measured with, reused to place it.
        var proposal: ProposedViewSize
    }

    public struct Line {
        var items: [Item] = []
        var height: CGFloat = 0
        var free: CGFloat = 0
    }

    /// Lines per offered width (nil when the width is unspecified), the row's own min-content
    /// size, and the items' min-content widths by subview index.
    public struct Cache {
        var lines: [CGFloat?: [Line]] = [:]
        var minContent: CGSize?
        var itemMins: [Int: CGFloat] = [:]
    }

    public func makeCache(subviews: Subviews) -> Cache { Cache() }

    public func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

    public func sizeThatFits(proposal: ProposedViewSize, subviews all: Subviews, cache: inout Cache) -> CGSize {
        let subviews = all.boxes
        if proposal.width == 0 {
            if let size = cache.minContent { return size }
            let size = minContentSize(subviews, cache: &cache)
            cache.minContent = size
            return size
        }
        let width = finiteWidth(proposal.width)
        let lines = lines(subviews, width: width, cache: &cache)
        let height = lines.reduce(0) { $0 + $1.height } + gap * CGFloat(max(0, lines.count - 1))
        let used = lines.map { line in line.items.reduce(0) { $0 + $1.width } + gap * CGFloat(max(0, line.items.count - 1)) }
        return CGSize(width: width ?? used.max() ?? 0, height: height)
    }

    public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews all: Subviews, cache: inout Cache) {
        all.placeEmpty(in: bounds)
        let subviews = all.boxes
        var y = bounds.minY
        for line in lines(subviews, width: finiteWidth(proposal.width), cache: &cache) {
            let (start, extra) = distribution(free: line.free, count: line.items.count)
            var x = bounds.minX + start
            for item in line.items {
                var proposal = item.proposal
                var dy: CGFloat = 0
                switch align {
                case "center": dy = (line.height - item.height) / 2
                case "end": dy = line.height - item.height
                case "stretch" where item.height < line.height:
                    // Stretch offers the line's height (a vertical Separator fills it).
                    proposal = ProposedViewSize(width: item.width, height: line.height)
                default: break
                }
                subviews[item.index].place(at: CGPoint(x: x, y: y + dy), anchor: .topLeading, proposal: proposal)
                x += item.width + gap + extra
            }
            y += line.height + gap
        }
    }

    // Never asks children for alignment guides (see OpenUIColumnLayout).
    public func explicitAlignment(of guide: HorizontalAlignment, in bounds: CGRect, proposal: ProposedViewSize,
                           subviews: Subviews, cache: inout Cache) -> CGFloat? { nil }

    public func explicitAlignment(of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize,
                           subviews: Subviews, cache: inout Cache) -> CGFloat? { nil }

    /// The answer to a zero-width (min-content) proposal: every item at its min-content width, on
    /// one line, or each on its own line when the row wraps.
    private func minContentSize(_ subviews: [LayoutSubview], cache: inout Cache) -> CGSize {
        let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: 0, height: nil)) }
        for (i, size) in sizes.enumerated() { cache.itemMins[i] = size.width }
        let gaps = gap * CGFloat(max(0, sizes.count - 1))
        if wrap {
            return CGSize(width: sizes.map(\.width).max() ?? 0, height: sizes.reduce(0) { $0 + $1.height } + gaps)
        }
        return CGSize(width: sizes.reduce(0) { $0 + $1.width } + gaps, height: sizes.map(\.height).max() ?? 0)
    }

    /// Item `index`'s min-content width: what it answers to a zero-width proposal (see
    /// `MinContent.swift`). Measured once per cache.
    private func minContentWidth(_ subviews: [LayoutSubview], _ index: Int, cache: inout Cache) -> CGFloat {
        if let width = cache.itemMins[index] { return width }
        let width = subviews[index].sizeThatFits(ProposedViewSize(width: 0, height: nil)).width
        cache.itemMins[index] = width
        return width
    }

    private func lines(_ subviews: [LayoutSubview], width: CGFloat?, cache: inout Cache) -> [Line] {
        if let lines = cache.lines[width] { return lines }
        let lines = arrange(subviews, width: width, cache: &cache)
        cache.lines[width] = lines
        return lines
    }

    /// Leading offset and extra space between items for a line with `free` points left over.
    private func distribution(free: CGFloat, count: Int) -> (CGFloat, CGFloat) {
        guard free > 0, count > 0 else { return (0, 0) }
        let n = CGFloat(count)
        switch justify {
        case "center": return (free / 2, 0)
        case "end": return (free, 0)
        case "between": return count > 1 ? (0, free / (n - 1)) : (0, 0)
        case "around": return (free / n / 2, free / n)
        case "evenly": return (free / (n + 1), free / (n + 1))
        default: return (0, 0)
        }
    }

    private func arrange(_ subviews: [LayoutSubview], width: CGFloat?, cache: inout Cache) -> [Line] {
        let maxWidth = width ?? .infinity
        var lines: [Line] = []
        var line = Line()
        var used: CGFloat = 0
        for (index, subview) in subviews.enumerated() {
            let grows = subview[OpenUIFlexGrow.self] && width != nil
            // A growing item starts from zero (flex-basis 0) and takes a share of the free space.
            let natural = grows ? .zero : subview.sizeThatFits(.unspecified)
            let item = Item(index: index, width: min(natural.width, maxWidth), height: natural.height,
                            grows: grows, proposal: .unspecified)
            let needed = line.items.isEmpty ? item.width : used + gap + item.width
            if wrap && !line.items.isEmpty && needed > maxWidth {
                lines.append(line)
                line = Line()
                used = item.width
            } else {
                used = needed
            }
            line.items.append(item)
        }
        if !line.items.isEmpty { lines.append(line) }
        return lines.map { finish($0, subviews: subviews, width: width, cache: &cache) }
    }

    /// CSS `flex: 1` sharing when every growing item with `min-width: 0` (`zeroMin`) keeps a zero
    /// floor: nil unless the other items fit and each such item gets at least 1 pt (a zero-width
    /// proposal would ask for its min-content size instead). `floor` holds the other items' widths
    /// and the min-content floors of growing items without `min-width: 0`.
    static func growWidths(_ floor: [CGFloat], growers: [Int], zeroMin: [Bool], width: CGFloat, gaps: CGFloat) -> [CGFloat]? {
        guard growers.contains(where: { zeroMin[$0] }) else { return nil }
        guard floor.reduce(0, +) + gaps <= width else { return nil }
        let grown = FlexShrink.grow(floor, growers: growers, available: width - gaps)
        guard growers.allSatisfy({ !zeroMin[$0] || grown[$0] >= 1 }) else { return nil }
        return grown
    }

    /// Shares free space among growing items (or shrinks an overflowing line), measures again
    /// the items whose width that changed, and sets the line height.
    private func finish(_ line: Line, subviews: [LayoutSubview], width: CGFloat?, cache: inout Cache) -> Line {
        var line = line
        let natural = line.items.map(\.width)
        let gaps = gap * CGFloat(max(0, line.items.count - 1))
        if let width {
            // A growing item starts from zero but, like CSS `flex: 1` with `min-width: auto`, is
            // never narrower than its min-content width.
            let growers = line.items.indices.filter { line.items[$0].grows }
            let zeroMin = line.items.map { subviews[$0.index][OpenUIZeroMinWidth.self] }
            var floor = natural
            for i in growers where !zeroMin[i] { floor[i] = minContentWidth(subviews, line.items[i].index, cache: &cache) }
            let grown = growers.isEmpty ? nil : Self.growWidths(floor, growers: growers, zeroMin: zeroMin, width: width, gaps: gaps)
            for i in growers where zeroMin[i] { floor[i] = minContentWidth(subviews, line.items[i].index, cache: &cache) }
            let total = floor.reduce(0, +) + gaps
            let free = width - total
            if let grown {
                for i in line.items.indices { line.items[i].width = grown[i] }
            } else if !growers.isEmpty && free >= 0 {
                let grown = FlexShrink.grow(floor, growers: growers, available: width - gaps)
                for i in line.items.indices { line.items[i].width = grown[i] }
            } else if free < 0 && total > gaps {
                // An overflowing line shrinks its items, never below their longest word; growing
                // items stay at theirs.
                let shrunk = FlexShrink.widths(floor, keeps: line.items.map { subviews[$0.index][OpenUIKeepsWidth.self] },
                                               available: width - gaps) { i in
                    minContentWidth(subviews, line.items[i].index, cache: &cache)
                }
                for i in line.items.indices { line.items[i].width = shrunk[i] }
            } else {
                line.free = max(0, free)
            }
        }
        for i in line.items.indices {
            let subview = subviews[line.items[i].index]
            // The natural measurement holds unless the item was clamped to the line, grown or shrunk.
            if line.items[i].grows || line.items[i].width != natural[i] || natural[i] == width {
                let proposal = ProposedViewSize(width: line.items[i].width, height: nil)
                line.items[i].proposal = proposal
                line.items[i].height = subview.sizeThatFits(proposal).height
            }
            line.height = max(line.height, line.items[i].height)
        }
        return line
    }
}
