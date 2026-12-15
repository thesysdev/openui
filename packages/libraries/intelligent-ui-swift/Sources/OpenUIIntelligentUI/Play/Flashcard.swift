// Flashcard: upstream's lib/Flashcard over components/Flashcard. One button
// that flips between a front and a back face. Both faces stay mounted, one over the other, so the
// card keeps the size of the larger; the face turned away is hidden from
// accessibility and from clicks, as upstream's aria-hidden face is. What a
// face holds draws but takes no clicks of its own: the card is one button.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import QuartzCore
import SwiftUI

/// Card that flips between front and back when tapped. Put several in a Carousel or Grid.
@OpenUIName("Flashcard")
@OpenUIComponent
struct OIUFlashcard: View {
    var front: OIUSlot
    var back: OIUSlot
    var hint: String?
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.reducesMotion) private var reducesMotion
    @State private var flipped = false
    @State private var hovering = false

    /// The flip: 0.45 s on upstream's curve, or none under Reduce Motion.
    static func flipAnimation(reducesMotion: Bool) -> Animation? {
        reducesMotion ? nil : .timingCurve(0.3, 0.7, 0.3, 1, duration: 0.45)
    }

    /// Under the front: upstream's `hint || "Tap to flip"`.
    static func hint(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "Tap to flip" }
        return value
    }

    /// The faces' border: borderStrong while the card is hovered.
    static func faceBorder(_ theme: IntelligentTheme, hovering: Bool) -> ThemeColor {
        hovering ? theme.borderStrong : theme.border
    }

    var body: some View {
        let border = Self.faceBorder(theme, hovering: hovering)
        Button {
            flipped.toggle()
        } label: {
            FlipStack(angle: flipped ? 180 : 0, flipped: flipped,
                      front: FlashcardFace(value: front, back: false, hint: Self.hint(hint), border: border),
                      back: FlashcardFace(value: back, back: true, hint: nil, border: border))
        }
        .buttonStyle(.plain)
        .frame(minWidth: 0, maxWidth: .infinity)
        .animation(Self.flipAnimation(reducesMotion: reducesMotion), value: flipped)
        .onHover { hovering = $0 }
        .accessibilityAddTraits(flipped ? [.isToggle, .isSelected] : .isToggle)
    }
}

/// One face: a word in large type, or the components it holds, centred on
/// a bordered panel. The back is a surface fill with smaller type.
private struct FlashcardFace: View {
    let value: OIUSlot
    let back: Bool
    let hint: String?
    let border: ThemeColor
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: theme.radiusXl, style: .circular)
        VStack(spacing: 8) {
            switch value {
            case let .text(word):
                // A string face is the card's word in inline Markdown.
                let metrics = back ? TextMetrics(16, 1.3, weight: 560) : TextMetrics(21, 1.3, weight: 640, tracking: -0.4)
                StyledWords(InlineText.parse(word), style: WordStyle(metrics: metrics, color: theme.ink))
            case let .nodes(nodes):
                ForEach(LayoutChild.items(nodes)) { $0.draw() }
            }
        }
        .multilineTextAlignment(.center)
        // The whole card is one button: what a face holds draws, but a
        // click anywhere on it flips the card, text included.
        .allowsHitTesting(false)
        .padding(.top, 20)
        .padding(.horizontal, 18)
        .padding(.bottom, 30)
        .frame(minWidth: 0, maxWidth: .infinity, maxHeight: .infinity)
        .background((back ? theme.surface : theme.canvas).color, in: shape)
        .clipControl(to: shape)
        .overlay {
            shape.strokeBorder(border.color, lineWidth: 1).allowsHitTesting(false)
        }
        .overlay(alignment: .bottom) {
            if let hint {
                Text(verbatim: hint)
                    .font(layoutFont(size: 11, weight: 400))
                    .foregroundStyle(theme.faint.color)
                    .lineLimit(1)
                    .padding(.bottom, 10)
                    .allowsHitTesting(false)
            }
        }
        .foregroundStyle(theme.ink.color)
    }
}

/// The two faces in one place, turned about the vertical axis. The front
/// shows until the turn passes 90°, then the back, already turned 180°, as
/// CSS `backface-visibility: hidden` does.
private struct FlipStack<Front: View, Back: View>: View, Animatable {
    var angle: Double
    let flipped: Bool
    let front: Front
    let back: Back

    nonisolated var animatableData: Double {
        get { angle }
        set { angle = newValue }
    }

    var body: some View {
        OverlapLayout(minHeight: 168) {
            front
                .modifier(FlipProjection(angle: angle))
                .opacity(angle < 90 ? 1 : 0)
                .allowsHitTesting(!flipped)
                .accessibilityHidden(flipped)
            back
                .modifier(FlipProjection(angle: angle - 180))
                .opacity(angle < 90 ? 0 : 1)
                .allowsHitTesting(flipped)
                .accessibilityHidden(!flipped)
        }
        .contentShape(Rectangle())
    }
}

/// `rotateY(angle)` about the centre, seen through upstream's 900 px perspective.
private struct FlipProjection: GeometryEffect {
    var angle: Double

    var animatableData: Double {
        get { angle }
        set { angle = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        guard angle.truncatingRemainder(dividingBy: 360) != 0 else { return ProjectionTransform() }
        var turn = CATransform3DIdentity
        turn.m34 = -1 / 900
        turn = CATransform3DRotate(turn, angle * .pi / 180, 0, 1, 0)
        let toCentre = CATransform3DMakeTranslation(-size.width / 2, -size.height / 2, 0)
        let back = CATransform3DMakeTranslation(size.width / 2, size.height / 2, 0)
        return ProjectionTransform(CATransform3DConcat(CATransform3DConcat(toCentre, turn), back))
    }
}

/// A CSS grid's single area: every child takes the size of the largest,
/// with a minimum height.
private struct OverlapLayout: Layout {
    var minHeight: CGFloat

    private func size(_ proposal: ProposedViewSize, _ subviews: Subviews) -> CGSize {
        let width = proposal.width.flatMap { $0.isFinite ? $0 : nil }
            ?? subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
        let height = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)).height }.max() ?? 0
        return CGSize(width: layoutPoints(width), height: layoutPoints(max(minHeight, height)))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        size(proposal, subviews)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let size = ProposedViewSize(bounds.size)
        for view in subviews {
            view.place(at: bounds.origin, anchor: .topLeading, proposal: size)
        }
    }
}
