// Where Celebration's confetti falls, and what counts as the person acting.
// The program's root container (a Col, Row, Box or Card written as `root`)
// installs the host: it counts presses in the program (a tap or click
// anywhere, or a key press while something in it has focus) and draws every
// burst its Celebrations report as an overlay the size of the root viewport,
// over everything in the program, taking no input. openui-rs uses an AppKit
// local event monitor and a child NSPanel over the window for the same.
import Observation
import SwiftUI

extension EnvironmentValues {
    /// The clock the 2.2 s burst sleeps on before the confetti goes. Tests
    /// use a controlled clock here, as Code's copy feedback does.
    @Entry var celebrationClock: any Clock<Duration> = ContinuousClock()
    /// The presses counted by the program's root container; nil outside one.
    @Entry var celebrationActivity: CelebrationActivity? = nil
    /// Test-only: told the bursts on screen each time they change.
    @Entry var celebrationBurstsChanged: (@MainActor @Sendable ([UUID]) -> Void)? = nil
}

/// The person's presses in the program, as upstream's capture-phase
/// `pointerdown` and `keydown` listeners on the document count them.
@MainActor @Observable final class CelebrationActivity {
    var presses = 0
}

/// The bursts on screen: one id per Celebration that is bursting.
struct CelebrationBursts: PreferenceKey {
    static let defaultValue: [UUID] = []
    static func reduce(value: inout [UUID], nextValue: () -> [UUID]) {
        value += nextValue()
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
            let colors = [theme.chart1, theme.chart2, theme.chart3, theme.chart4, theme.chart5, theme.chart6].map(\.color)
            content
                .environment(\.celebrationActivity, activity)
                .simultaneousGesture(SpatialTapGesture().onEnded { _ in activity.presses += 1 })
                .onKeyPress(phases: .down) { _ in
                    activity.presses += 1
                    return .ignored
                }
                .onPreferenceChange(CelebrationBursts.self) { bursts in
                    MainActor.assumeIsolated { burstsChanged?(bursts) }
                }
                .overlayPreferenceValue(CelebrationBursts.self, alignment: .topLeading) { bursts in
                    ZStack(alignment: .topLeading) {
                        ForEach(bursts, id: \.self) { _ in
                            ConfettiView(pieces: Confetti.pieces, colors: colors)
                        }
                    }
                    .frame(width: viewport?.width, height: viewport?.height, alignment: .topLeading)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                }
        } else {
            content
        }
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

enum Confetti {
    static let pieces = (0..<70).map(ConfettiPiece.init(id:))
    /// How long a burst stays before it is removed.
    static let lifetime: Duration = .milliseconds(2200)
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
