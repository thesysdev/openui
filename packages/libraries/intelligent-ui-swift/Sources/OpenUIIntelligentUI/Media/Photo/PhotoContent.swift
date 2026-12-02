// The loading photo inside Image's box (openui-rs's PhotoContent). openui-rs
// asks an AppKit probe whether the box is in its window and scroll views;
// here the box's own geometry says so: its size (with the display scale) and
// whether it intersects the SwiftUI scroll viewports around it. Each time the
// photo appears it takes a fresh budget scope, and it cancels it when it
// disappears, which releases its download and decoded frames.
import SwiftUI

/// Where a photo is placed: the pixel size it decodes to, in one scope.
struct PhotoPlacement: Equatable {
    let size: PhotoSize
    let scope: PhotoBudget.Scope

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.size == rhs.size && lhs.scope === rhs.scope
    }
}

struct PhotoContent: View {
    let source: PhotoSource
    let fit: ContentMode
    let alt: String
    let onFailure: () -> Void
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.reducesMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale
    @Environment(\.photoBudget) private var budget
    @State private var scope: PhotoBudget.Scope?
    @State private var size: CGSize = .zero
    @State private var intersectsScrollViewport = false
    @State private var loaded: Loaded?
    @State private var opacity = 0.0

    private struct Loaded {
        let start: Date
        let reservation: PhotoBudget.Reservation
    }

    private var admission: PhotoPlacement? {
        guard intersectsScrollViewport, let scope, scope.isCurrent,
              let pixels = PhotoSize(points: size, scale: displayScale, cover: fit == .fill) else { return nil }
        return PhotoPlacement(size: pixels, scope: scope)
    }

    var body: some View {
        let admission = admission
        GeometryReader { proxy in
            Group {
                if let loaded {
                    bitmap(loaded).opacity(opacity)
                } else if admission != nil {
                    shimmer
                }
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
        .onGeometryChange(for: CGSize.self) { $0.size } action: { size = $0 }
        .onGeometryChange(for: Bool.self, of: Self.intersectsScrollViewport) { intersectsScrollViewport = $0 }
        .onAppear { scope = budget.makeScope() }
        .onDisappear {
            drop()
            scope?.cancel()
            scope = nil
        }
        .onChange(of: admission) { drop() }
        .task(id: admission) {
            guard let admission, let reservation = await admission.scope.reserve() else { return }
            guard !Task.isCancelled, admission == self.admission else {
                reservation.release()
                return
            }
            let drawn = await reservation.load(source, size: admission.size)
            guard !Task.isCancelled, admission == self.admission else {
                reservation.release()
                return
            }
            if drawn {
                loaded = Loaded(start: Date(), reservation: reservation)
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.3)) { opacity = 1 }
            } else {
                reservation.release()
                onFailure()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isImage)
        .accessibilityLabel(Text(verbatim: alt))
        .accessibilityHidden(alt.isEmpty)
    }

    /// Lets go of the shown photo: its frames return to the budget.
    private func drop() {
        loaded?.reservation.release()
        loaded = nil
        opacity = 0
    }

    /// The reservation owns the raster and clears it when its hold is
    /// released, so a released photo stops drawing and shows the background.
    @ViewBuilder private func bitmap(_ loaded: Loaded) -> some View {
        if let raster = loaded.reservation.raster {
            if let animation = raster.animation {
                TimelineView(.animation(minimumInterval: 1.0 / 60)) { context in
                    let frame = animation.frame(at: context.date.timeIntervalSince(loaded.start))
                    bitmap(frame ?? raster.first)
                }
            } else {
                bitmap(raster.first)
            }
        }
    }

    private func bitmap(_ image: CGImage) -> some View {
        Image(decorative: image, scale: 1).resizable().aspectRatio(contentMode: fit)
    }

    private var shimmer: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let cycle = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4
            let center = reduceMotion ? 0.5 : 1.4 - 1.8 * cycle
            LinearGradient(colors: [.clear, theme.canvas.color.opacity(0.55), .clear],
                           startPoint: UnitPoint(x: center - 0.35, y: 0.4),
                           endPoint: UnitPoint(x: center + 0.35, y: 0.6))
        }
    }

    nonisolated private static func intersectsScrollViewport(_ proxy: GeometryProxy) -> Bool {
        // SwiftUI clips scrolling content in its own coordinate spaces.
        for axis in [Axis.horizontal, .vertical] {
            let space = NamedCoordinateSpace.scrollView(axis: axis)
            guard let viewport = proxy.bounds(of: space) else { continue }
            let visible = CGRect(origin: .zero, size: viewport.size).intersection(proxy.frame(in: space))
            if visible.isEmpty { return false }
        }
        return !proxy.size.width.isZero && !proxy.size.height.isZero
    }
}
