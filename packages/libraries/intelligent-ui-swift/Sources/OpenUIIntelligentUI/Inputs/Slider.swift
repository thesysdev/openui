// Slider: upstream's lib/Slider over components/Slider (slider.styles.ts): its label and value above
// (13/1.4; the value 12/560 with tabular digits, formatted with the unit: a currency sign before it,
// anything else after), a 24-point pill track (the range-track tint, 3 points inside its edge) with
// an 18-point thumb in a 40-point hit area, and optional mark labels under the track (11/18 muted).
// A press or drag on the track moves the thumb to that point, snapped to step; the arrow keys and
// VoiceOver step it.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

/// A Slider's mark: a label under the track at a value.
@OpenUIModel(.inline)
struct OIUSliderMark {
    var value: Double
    var label: String
}

/// Shows label and value; unit like "%" or "$" formats the value.
@OpenUIName("Slider")
@OpenUIComponent
struct OIUSlider: View {
    @OpenUIBinding var value: Double
    var min: Double
    var max: Double
    var step: Double?
    var label: String?
    var unit: String?
    var marks: [OIUSliderMark]?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        let range = SliderRange(min: min, max: max, step: step)
        OpenUIFormField(name, value: $value) { field in
            let shown = range.clamped(field.value)
            let readout = SliderRange.readout(shown, unit: unit)
            VStack(alignment: .leading, spacing: 0) {
                if label?.isEmpty == false || unit != nil {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(verbatim: label ?? "")
                            .font(.system(size: 13))
                            .foregroundStyle(theme.ink.color)
                            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                        Text(verbatim: readout)
                            .font(layoutFont(size: 12, weight: 560).monospacedDigit())
                            .foregroundStyle(theme.ink.color)
                            .lineLimit(1)
                            .fixedSize()
                    }
                    .oiuLineHeight(13 * 1.4, size: 13)
                }
                SliderTrack(range: range, value: shown, enabled: field.enabled) { next in
                    if field.enabled, next != field.value { field.value = next }
                }
                .accessibilityLabel(Text(verbatim: label.flatMap { $0.isEmpty ? nil : $0 } ?? "Value"))
                .accessibilityValue(Text(verbatim: readout))
                let shownMarks = range.marks(marks ?? [])
                if !shownMarks.isEmpty {
                    SliderMarks(marks: shownMarks, range: range)
                        .padding(.top, -2)
                        .accessibilityHidden(true)
                }
            }
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// upstream's Slider arithmetic: min falls back to 0, max to min + 100 unless above min, step to 1
/// unless positive; a value outside the range is clamped, one that is not finite shows min.
struct SliderRange: Equatable {
    let min: Double
    let max: Double
    let step: Double

    init(min: Double, max: Double, step: Double?) {
        let low = min.isFinite ? min : 0
        self.min = low
        self.max = max.isFinite && max > low ? max : low + 100
        if let step, step > 0 { self.step = step } else { self.step = 1 }
    }

    func clamped(_ value: Double) -> Double {
        value.isFinite ? Swift.min(max, Swift.max(min, value)) : min
    }

    /// The value at a fraction of the track, snapped to step from min, as a range input snaps.
    func value(at fraction: Double) -> Double {
        let raw = min + Swift.min(1, Swift.max(0, fraction)) * (max - min)
        let steps = ((raw - min) / step).rounded()
        var snapped = min + steps * step
        if snapped > max { snapped -= step }
        // Drop binary noise (0.1 + 0.2), as the browser's decimal step arithmetic does.
        return Swift.max(min, (snapped * 1e10).rounded() / 1e10)
    }

    func fraction(_ value: Double) -> Double { (clamped(value) - min) / (max - min) }

    /// One step up or down from `value`, within the range.
    func stepped(_ value: Double, by count: Double) -> Double {
        clamped(((clamped(value) + count * step) * 1e10).rounded() / 1e10)
    }

    /// The marks inside the range, in order.
    func marks(_ marks: [OIUSliderMark]) -> [OIUSliderMark] {
        marks.filter { $0.value.isFinite && $0.value >= min && $0.value <= max }
    }

    /// The value as upstream writes it: grouped, at most two decimals, a currency sign before it and
    /// any other unit after.
    static func readout(_ value: Double, unit: String?) -> String {
        let number = value.isFinite ? OIUFn.localeNumber(value) : ""
        let unit = unit ?? ""
        let prefix = unit.unicodeScalars.first.map { "$€£¥₹".unicodeScalars.contains($0) } ?? false
        return prefix ? unit + number : number + unit
    }
}

/// The track and thumb in their 40-point hit area.
private struct SliderTrack: View {
    let range: SliderRange
    let value: Double
    let enabled: Bool
    let change: (Double) -> Void
    @Environment(\.intelligentTheme) private var theme
    @FocusState private var focused: Bool

    static let height: CGFloat = 40
    static let track: CGFloat = 24
    static let thumb: CGFloat = 18
    static let inset: CGFloat = 3

    /// A press or drag at `x`: the thumb's centre goes there, snapped to step.
    private func move(to x: CGFloat, travel: CGFloat) {
        guard enabled, travel > 0 else { return }
        focused = true
        change(range.value(at: (x - Self.inset - Self.thumb / 2) / travel))
    }

    var body: some View {
        GeometryReader { proxy in
            let width = proxy.size.width
            let travel = Swift.max(0, width - 2 * Self.inset - Self.thumb)
            let x = Self.inset + travel * range.fraction(value)
            ZStack(alignment: .leading) {
                Capsule().fill(theme.rangeTrack.color)
                    .frame(height: Self.track)
                Circle().fill(theme.rangeThumb.color)
                    .frame(width: Self.thumb, height: Self.thumb)
                    .offset(x: x)
            }
            .frame(width: width, height: Self.height)
            .overlay {
                if focused {
                    Capsule().stroke(theme.focus.color, lineWidth: 2).padding(-2)
                        .frame(height: Self.track).allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { drag in move(to: drag.location.x, travel: travel) }
                .onEnded { drag in move(to: drag.location.x, travel: travel) })
        }
        .frame(height: Self.height)
        .focusable(enabled)
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(keys: [.leftArrow, .downArrow, .rightArrow, .upArrow, .home, .end]) { press in
            guard enabled else { return .ignored }
            switch press.key {
            case .leftArrow, .downArrow: change(range.stepped(value, by: -1))
            case .rightArrow, .upArrow: change(range.stepped(value, by: 1))
            case .home: change(range.min)
            default: change(range.value(at: 1))
            }
            return .handled
        }
        .accessibilityElement()
        .accessibilityAdjustableAction { direction in
            guard enabled else { return }
            switch direction {
            case .increment: change(range.stepped(value, by: 1))
            case .decrement: change(range.stepped(value, by: -1))
            @unknown default: break
            }
        }
    }
}

/// The mark labels: each centred under its point of the track, the first and last kept inside it.
private struct SliderMarks: View {
    let marks: [OIUSliderMark]
    let range: SliderRange
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        MarkLayout(fractions: marks.map { ($0.value - range.min) / (range.max - range.min) }) {
            ForEach(marks.indices, id: \.self) { index in
                Text(verbatim: marks[index].label)
                    .font(.system(size: 11).monospacedDigit())
                    .foregroundStyle(theme.muted.color)
                    .lineLimit(1)
                    .fixedSize()
            }
        }
        .frame(height: 18)
    }
}

/// Places each label at `thumb / 2 + (width - thumb) * fraction`: centred, or from 9 points before
/// it at the start edge and to 9 points after it at the end edge.
private struct MarkLayout: Layout {
    let fractions: [Double]

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: proposal.width ?? 0, height: 18)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let thumb: CGFloat = 18
        for (view, fraction) in zip(subviews, fractions) {
            let size = view.sizeThatFits(.unspecified)
            let at = bounds.minX + thumb / 2 + (bounds.width - thumb) * fraction
            let x = fraction <= 0.02 ? at - 9 : fraction >= 0.98 ? at - size.width + 9 : at - size.width / 2
            view.place(at: CGPoint(x: x, y: bounds.minY + (18 - size.height) / 2), proposal: .unspecified)
        }
    }
}
