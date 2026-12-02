import CoreGraphics

/// How a row line shares its width: growing items take the free space, and an overflowing line
/// shrinks its items (CSS `flex-shrink: 1` with `min-width: auto`).
///
/// Items shrink in proportion to their width. Items that keep their width (tags) are left alone
/// while the others can absorb the overflow and keep at least half their width; otherwise every
/// item shrinks. No item shrinks below its min-content width (its longest word): an item that
/// would is frozen there and the rest share what is left, as CSS resolves flexible lengths. When
/// even the min-content widths do not fit, the line is wider than the row and overflows it.
enum FlexShrink {
    /// `natural`: the items' widths; `available`: the row width minus the gaps; `minimum(i)`:
    /// item i's min-content width, asked only when shrinking needs it.
    static func widths(_ natural: [CGFloat], keeps: [Bool], available: CGFloat,
                       minimum: (Int) -> CGFloat) -> [CGFloat] {
        let fixed = natural.indices.filter { keeps[$0] }.reduce(0) { $0 + natural[$1] }
        let shrinkable = natural.reduce(0, +) - fixed
        let othersScale = shrinkable > 0 ? (available - fixed) / shrinkable : 0
        var frozen = othersScale >= 0.5 ? keeps : natural.map { _ in false }
        var widths = natural
        var mins: [Int: CGFloat] = [:]
        func minContent(_ i: Int) -> CGFloat {
            if let m = mins[i] { return m }
            let m = minimum(i)
            mins[i] = m
            return m
        }
        while true {
            let open = natural.indices.filter { !frozen[$0] }
            guard !open.isEmpty else { break }
            let room = max(0, available - natural.indices.filter { frozen[$0] }.reduce(0) { $0 + widths[$1] })
            let base = open.reduce(0) { $0 + natural[$1] }
            let scale = base > 0 ? room / base : 0
            var violated = false
            for i in open {
                widths[i] = natural[i] * scale
                if widths[i] < minContent(i) {
                    // Never wider than its own width, unless it had none (a growing item's zero basis).
                    widths[i] = natural[i] > 0 ? min(minContent(i), natural[i]) : minContent(i)
                    frozen[i] = true
                    violated = true
                }
            }
            if !violated { break }
        }
        return widths
    }

    /// Growing items (`flex: 1`, basis zero) share what the others leave, in equal parts, but none
    /// gets less than its min-content width (`floor`): an item whose share is too small keeps its
    /// floor and the rest share what is left. The caller checks that the floors fit.
    static func grow(_ floor: [CGFloat], growers: [Int], available: CGFloat) -> [CGFloat] {
        var widths = floor
        let others = floor.indices.filter { !growers.contains($0) }.reduce(0) { $0 + floor[$1] }
        var open = growers
        while !open.isEmpty {
            let kept = growers.filter { !open.contains($0) }.reduce(0) { $0 + floor[$1] }
            let share = (available - others - kept) / CGFloat(open.count)
            let small = open.filter { floor[$0] > share }
            if small.isEmpty {
                for i in open { widths[i] = share }
                break
            }
            open.removeAll { small.contains($0) }
        }
        return widths
    }
}
