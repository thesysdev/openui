// Where Celebration's confetti falls, and what counts as the person acting.
// The program's root container (a Col, Row, Box or Card written as `root`)
// installs the host: it counts presses in the program (a tap or click
// anywhere, or a key press while something in it has focus) and draws every
// burst its Celebrations report as an overlay the size of the root viewport,
// over the part of the program on screen, taking no input.
import Observation
import SwiftUI

extension EnvironmentValues {
    /// The clock the 2.2 s burst sleeps on before the confetti goes. Tests
    /// use a controlled clock here, as Code's copy feedback does.
    @Entry @_spi(OpenUIIntelligentUIParts) public var celebrationClock: any Clock<Duration> = ContinuousClock()
    /// The presses counted by the program's root container; nil outside one.
    @Entry @_spi(OpenUIIntelligentUIParts) public var celebrationActivity: CelebrationActivity? = nil
    /// Test-only: told the bursts on screen each time they change.
    @Entry var celebrationBurstsChanged: CelebrationBurstsObserver? = nil
}

/// Test-only: a closure told the bursts on screen. An object, because an environment value that
/// is a bare closure cannot be compared and would invalidate its readers on every update.
final class CelebrationBurstsObserver: Sendable {
    let changed: @MainActor @Sendable ([UUID]) -> Void
    init(_ changed: @escaping @MainActor @Sendable ([UUID]) -> Void) { self.changed = changed }
}

/// The person's presses in the program, as upstream's capture-phase
/// `pointerdown` and `keydown` listeners on the document count them, and the
/// bursts its Celebrations report.
@MainActor @Observable @_spi(OpenUIIntelligentUIParts) public final class CelebrationActivity {
    public internal(set) var presses = 0
    /// The bursts on screen: one id per Celebration that is bursting, in the order they began.
    /// Celebrations report here rather than through a preference: a preference read at the root
    /// is collected from every view of the program on every update, so it cost each streamed
    /// chunk time in proportion to the whole answer.
    private(set) var bursts: [UUID] = []

    /// A Celebration's burst changed from `old` to `new` (nil: not bursting).
    public func replace(_ old: UUID?, with new: UUID?) {
        guard old != new else { return }
        if let old { bursts.removeAll { $0 == old } }
        if let new, !bursts.contains(new) { bursts.append(new) }
    }
}

/// Installs the confetti overlay and the press counter on the root container.
struct CelebrationHost: ViewModifier {
    let active: Bool
    /// The root viewport; nil before it is measured (the container's own size then).
    let viewport: CGSize?
    @State private var activity = CelebrationActivity()
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.celebrationBurstsChanged) private var burstsChanged

    func body(content: Content) -> some View {
        if active {
            content
                .environment(\.celebrationActivity, activity)
                .simultaneousGesture(SpatialTapGesture().onEnded { _ in activity.presses += 1 })
                .onKeyPress(phases: .down) { _ in
                    activity.presses += 1
                    return .ignored
                }
                .overlay(alignment: .topLeading) {
                    CelebrationOverlay(activity: activity, viewport: viewport, theme: theme, changed: burstsChanged?.changed)
                }
        } else {
            content
        }
    }
}

/// The bursts' confetti. Only this view reads the bursts, so a burst redraws the overlay, not the program.
struct CelebrationOverlay: View {
    let activity: CelebrationActivity
    let viewport: CGSize?
    let theme: IntelligentTheme
    let changed: (@MainActor @Sendable ([UUID]) -> Void)?

    var body: some View {
        let bursts = activity.bursts
        let colors = [theme.chart1, theme.chart2, theme.chart3, theme.chart4, theme.chart5, theme.chart6].map(\.color)
        ZStack(alignment: .topLeading) {
            ForEach(bursts, id: \.self) { _ in
                ConfettiView(pieces: Confetti.pieces, colors: colors)
            }
        }
        .frame(width: viewport?.width, height: viewport?.height, alignment: .topLeading)
        // The overlay starts at the root's top. In a scroll view scrolled past it, move it to the
        // part on screen, as upstream's fixed layer stays with the window.
        .visualEffect { overlay, geometry in
            overlay.offset(Self.offset(showing: geometry.frame(in: .scrollView)))
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onChange(of: bursts) { _, bursts in changed?(bursts) }
    }
}

extension CelebrationOverlay {
    /// How far to move an overlay whose frame in its scroll view is `frame`, so it covers the
    /// visible part: nothing until the scroll view has scrolled past its top or leading edge.
    nonisolated static func offset(showing frame: CGRect) -> CGSize {
        CGSize(width: max(0, -frame.minX), height: max(0, -frame.minY))
    }
}

/// One piece of confetti, from upstream's inline styles for piece `i`.
struct ConfettiPiece: Equatable, Identifiable {
    let id: Int
    /// `left: (i * 37) % 100 %`, as a fraction of the width.
    var left: Double { Double((id * 37) % 100) / 100 }
    /// Chart colours 1 to 6 in turn: an index into them.
    var color: Int { id % 6 }
    var delay: Duration { .milliseconds((id % 10) * 40) }
    var duration: Duration { .milliseconds(1200 + (id * 53) % 900) }
    /// Sideways drift in points, -100 to 99.
    var drift: Double { Double((id * 71) % 200 - 100) }
    /// Turn in degrees, 0 to 719.
    var spin: Double { Double((id * 97) % 720) }
}

@_spi(OpenUIIntelligentUIParts) public enum Confetti {
    static let pieces = (0..<70).map(ConfettiPiece.init(id:))
    /// How long a burst stays before it is removed.
    public static let lifetime: Duration = .milliseconds(2200)
}

/// The pieces, each falling from just above the top to 105% of the height.
struct ConfettiView: View {
    let pieces: [ConfettiPiece]
    let colors: [Color]

    var body: some View {
        GeometryReader { proxy in
            ForEach(pieces) { piece in
                FallingPiece(piece: piece, color: colors.isEmpty ? .clear : colors[piece.color % colors.count],
                             size: proxy.size)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

private struct FallingPiece: View {
    let piece: ConfettiPiece
    let color: Color
    let size: CGSize
    @State private var fallen = false

    private static func seconds(_ duration: Duration) -> Double {
        Double(duration.components.seconds) + Double(duration.components.attoseconds) / 1e18
    }

    var body: some View {
        RoundedRectangle(cornerRadius: 2, style: .circular)
            .fill(color)
            .frame(width: 8, height: 12)
            .rotationEffect(.degrees(fallen ? piece.spin : 0))
            .offset(x: fallen ? piece.drift : 0, y: fallen ? size.height * 1.05 : 0)
            .opacity(fallen ? 0.7 : 1)
            .position(x: piece.left * size.width + 4, y: -6)
            .onAppear {
                withAnimation(.timingCurve(0.2, 0.6, 0.4, 1, duration: Self.seconds(piece.duration))
                    .delay(Self.seconds(piece.delay))) {
                    fallen = true
                }
            }
    }
}
