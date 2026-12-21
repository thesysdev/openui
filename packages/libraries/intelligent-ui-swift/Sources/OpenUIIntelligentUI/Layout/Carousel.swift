// Carousel: upstream's lib/Carousel over react-components' carousel. A
// horizontal track that scrolls and snaps to its items, fades at an edge with
// more items behind it, and (with a pointer, on the Mac) shows Previous and
// Next buttons there. On a touch screen the row is swiped, as upstream hides
// the buttons under `(hover: none)`.
import OpenUI
import SwiftUI

/// Horizontal row that scrolls and snaps, each child an item itemWidth px wide (default 240): photos, cards, options, days.
@OpenUIName("Carousel")
@OpenUIComponent
struct OIUCarousel: View {
    var children: [OIUNode]
    var itemWidth: Double?
    var gap: Double?
    @State private var contentExtent: CGFloat = 0
    /// The edges the body draws (fades and arrows), set only when one changes.
    @State private var viewport = CarouselViewport()
    /// The scroll offset, read by the arrows when pressed. Not state: the track reports it on
    /// every scrolled frame, and the body does not draw it.
    @State private var scroll = CarouselScrollPosition()
    @Environment(\.reducesMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale

    /// Each child is an item, a string too: upstream's wrapper renders each
    /// list entry on its own.
    private var items: [CarouselItem] {
        // Keyed by position, as upstream's `key={i}`.
        children.map(\.entry).enumerated().map { key, entry in
            switch entry {
            case let .child(child):
                CarouselItem(id: key, child: LayoutChild(id: key, content: .child(child), previous: nil))
            case let .scalar(value):
                CarouselItem(id: key, child: LayoutChild(id: key, content: .text(value.displayString), previous: nil))
            }
        }
    }

    private var itemPoints: CGFloat { min(640, max(80, itemWidth ?? 240)) }
    private var gapPoints: CGFloat { layoutPoints(Spacing.points(gap) ?? 12) }

    var body: some View {
        let items = items
        ScrollViewReader { proxy in
            OIUScrollView(.horizontal) {
                HStack(alignment: .top, spacing: gapPoints) {
                    ForEach(items) { item in
                        VStack(alignment: .leading, spacing: 0) {
                            let child = item.child.child
                            item.child.drawCell(stretches: child?.is(OIUCard.self) == true || child?.is(OIUPressable.self) == true)
                        }
                        .containerRelativeFrame(.horizontal, alignment: .leading) { width, _ in
                            usedItemWidth(in: width)
                        }
                        .id(item.id)
                    }
                }
                .environment(\.insideCarousel, true)
                .scrollTargetLayout()
                .backgroundPreferenceValue(CarouselBounds.self) { bounds in
                    GeometryReader { track in
                        let end = bounds.reduce(CGFloat.zero) { max($0, track[$1].maxX) }
                        SwiftUI.Color.clear.onChange(of: layoutPoints(end), initial: true) { _, width in
                            contentExtent = width
                        }
                    }
                }
                .frame(minWidth: contentExtent, alignment: .leading)
                .frame(minHeight: 0, maxHeight: .infinity, alignment: .topLeading)
                .onGeometryChange(for: CarouselScroll.self) { geometry in
                    CarouselScroll(offset: -geometry.frame(in: .named(CarouselScroll.space)).minX,
                                   content: geometry.size.width)
                } action: { position in
                    scroll.offset = position.offset
                    update(content: position.content)
                }
            }
            .coordinateSpace(.named(CarouselScroll.space))
            .scrollIndicators(.hidden)
            .scrollTargetBehavior(.viewAligned)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { update(width: $0) }
            .frame(maxWidth: naturalTrackWidth(items.count), alignment: .leading)
            .clipContainer()
            .mask {
                HStack(spacing: 0) {
                    if viewport.previous { fade(from: .leading, to: .trailing) }
                    SwiftUI.Color.black
                    if viewport.next { fade(from: .trailing, to: .leading) }
                }
            }
            .frame(minWidth: 0, idealWidth: naturalTrackWidth(items.count), maxWidth: .infinity, alignment: .leading)
            #if os(macOS)
            .overlay(alignment: .leading) {
                if viewport.previous { arrow(previous: true, items: items, proxy: proxy) }
            }
            .overlay(alignment: .trailing) {
                if viewport.next { arrow(previous: false, items: items, proxy: proxy) }
            }
            #endif
            .clipContainer()
        }
    }

    /// Recomputes the edges from the scroll position and writes them only when they change, so
    /// scrolling redraws the carousel when a fade or an arrow comes or goes, not every frame.
    private func update(width: CGFloat? = nil, content: CGFloat? = nil) {
        if let width { scroll.width = width }
        if let content { scroll.content = content }
        let edges = CarouselViewport(width: scroll.width, previous: scroll.offset > 0,
                                     next: ceil(scroll.offset) + scroll.width < scroll.content)
        if edges != viewport { viewport = edges }
    }

    private func naturalTrackWidth(_ count: Int) -> CGFloat {
        layoutPoints(CGFloat(count) * itemPoints + CGFloat(max(0, count - 1)) * gapPoints)
    }

    private func usedItemWidth(in viewportWidth: CGFloat) -> CGFloat {
        min(itemPoints, 0.85 * viewportWidth)
    }

    private func fade(from: UnitPoint, to: UnitPoint) -> some View {
        LinearGradient(colors: [.clear, .black], startPoint: from, endPoint: to)
            .frame(width: min(40, viewport.width / 2))
    }

    /// The item an arrow scrolls to: the one after (or before) the first
    /// fully visible item.
    func destination(previous: Bool, count: Int) -> Int? {
        let stride = usedItemWidth(in: viewport.width) + gapPoints
        guard stride > 0, count > 0 else { return nil }
        // The scroll view rounds a settled item edge to a device pixel.
        // Between edges, upstream starts at the first fully visible item.
        let index = scroll.offset / stride
        let nearest = index.rounded()
        let firstVisible = abs(scroll.offset - nearest * stride) <= 1 / displayScale ? nearest : ceil(index)
        // Overflow can scroll every item origin past the leading edge.
        let last = CGFloat(count - 1)
        let current = min(last, max(0, firstVisible))
        return Int(min(last, max(0, current + (previous ? -1 : 1))))
    }

    #if os(macOS)
    private func arrow(previous: Bool, items: [CarouselItem], proxy: ScrollViewProxy) -> some View {
        CarouselArrow(previous: previous) {
            guard let index = destination(previous: previous, count: items.count) else { return }
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.22)) {
                proxy.scrollTo(items[index].id, anchor: .leading)
            }
        }
        .padding(.horizontal, 8)
    }
    #endif
}

private struct CarouselItem: Identifiable {
    let id: Int
    let child: LayoutChild
}

// Collect laid-out descendant bounds in the track's coordinates. Snap
// targets retain their capped widths even when nested layout extends farther.
struct CarouselBounds: PreferenceKey {
    static var defaultValue: [Anchor<CGRect>] { [] }
    static func reduce(value: inout [Anchor<CGRect>], nextValue: () -> [Anchor<CGRect>]) {
        value.append(contentsOf: nextValue())
    }
}

/// Where the track is scrolled to, read in the scroll view's own space.
private struct CarouselScroll: Equatable {
    static let space = "OIUCarousel.scroll"
    var offset: CGFloat
    var content: CGFloat
}

/// What the carousel draws from its scroll position: the track's width and whether items lie
/// behind either edge.
private struct CarouselViewport: Equatable {
    var width: CGFloat = 0
    var previous = false
    var next = false
}

/// The track's latest scroll position, kept by reference outside SwiftUI's state.
private final class CarouselScrollPosition {
    var width: CGFloat = 0
    var content: CGFloat = 0
    var offset: CGFloat = 0
}

#if os(macOS)
private struct CarouselArrow: View {
    let previous: Bool
    let action: () -> Void
    @State private var hover = false
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        Button(action: action) {
            Image(systemName: previous ? "chevron.left" : "chevron.right")
                .font(.system(size: 16)).foregroundStyle(theme.ink.color)
                .frame(width: 34, height: 34)
                .background((hover ? theme.glassHover : theme.glass).color, in: Circle())
                .background(.thinMaterial, in: Circle())
                .overlay { Circle().strokeBorder((hover ? theme.glassRingHover : theme.glassRing).color) }
                // The overlay proposes the track's size. Give the button itself
                // only the visible slice.
                .frame(minWidth: 0, maxWidth: 34, minHeight: 0, maxHeight: 34)
                .clipControl(to: ArrowHitShape())
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .accessibilityLabel(previous ? "Previous" : "Next")
    }
}

// Preserve the 34-point circle when the track crops its top or sides.
private struct ArrowHitShape: Shape {
    func path(in rect: CGRect) -> Path {
        let circle = CGRect(x: rect.midX - 17, y: rect.midY - 17, width: 34, height: 34)
        return Path(ellipseIn: circle).intersection(Path(rect))
    }
}
#endif
