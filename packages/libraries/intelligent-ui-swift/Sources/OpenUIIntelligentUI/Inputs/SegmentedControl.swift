// SegmentedControl: upstream's lib/SegmentedControl over components/SegmentedControl
// (segmentedControl.styles.ts): a pill track (the surface, 3 points of padding, 2 between options)
// whose options are the kit's small ghost Button reshaped into segments: 13/1.4 muted text, 6 by 14
// padding, no fill until chosen; the chosen one is a raised pill (the canvas, the surface-strong on
// dark) with a shadow and a hairline ring, its label ink at 560. block fills the column, each
// segment sharing its width; otherwise the track hugs its options and scrolls sideways when narrow.
import OpenUI
import SwiftUI

/// 2 to 4 short choices in a row.
@OpenUIName("SegmentedControl")
@OpenUIComponent
struct OIUSegmentedControl: View {
    @OpenUIBinding var value: String
    var options: [OIUOption]
    var block: Bool?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: nil, generated: generatedName)
        let items = options.map(\.item)
        let block = block == true
        OpenUIFormField(name, value: $value) { field in
            let track = HStack(spacing: 2) {
                ForEach(items.indices, id: \.self) { index in
                    OIUSegment(item: items[index], chosen: items[index].value == field.value, block: block) {
                        if field.enabled { field.value = items[index].value }
                    }
                }
            }
            .padding(3)
            .background(theme.surface.color, in: Capsule())
            .disabled(!field.enabled)
            .accessibilityElement(children: .contain)
            if block {
                track.frame(maxWidth: .infinity)
            } else {
                ViewThatFits(in: .horizontal) {
                    track.fixedSize()
                    OIUScrollView(.horizontal, showsIndicators: false) { track.fixedSize() }
                }
            }
        }
    }
}

private struct OIUSegment: View {
    let item: OIUOptionItem
    let chosen: Bool
    let block: Bool
    let pick: () -> Void
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.intelligentViewport) private var viewport
    @Environment(\.controlHoverOverride) private var hoverOverride
    @State private var pointer = false

    var body: some View {
        let hovered = hoverOverride ?? pointer
        let fill = colorScheme == .dark ? theme.surfaceStrong : theme.canvas
        let narrow = (viewport?.width ?? .infinity) <= 640
        Button(action: pick) {
            Text(verbatim: item.label)
                .font(layoutFont(size: 13, weight: chosen ? 560 : 400))
                .lineLimit(1)
                .foregroundStyle((chosen || hovered ? theme.ink : theme.muted).color)
                .padding(.vertical, 6)
                .padding(.horizontal, narrow ? 11 : 14)
                .frame(maxWidth: block ? .infinity : nil)
                .background {
                    if chosen {
                        ZStack {
                            // shadowSm's layers (CSS spread is not drawn).
                            ForEach(theme.shadowSm.indices, id: \.self) { index in
                                let layer = theme.shadowSm[index]
                                Capsule().fill(fill.color)
                                    .shadow(color: layer.color.color, radius: layer.blur / 2, x: layer.x, y: layer.y)
                            }
                            Capsule().fill(fill.color)
                                .overlay { Capsule(style: .circular).strokeBorder(theme.border.color, lineWidth: 1) }
                        }
                    }
                }
                .contentShape(.interaction, Capsule())
                .animation(.easeOut(duration: 0.2), value: chosen)
        }
        .buttonStyle(.plain)
        .onHover { pointer = $0 }
        .accessibilityLabel(Text(verbatim: item.label))
        .accessibilityAddTraits(chosen ? [.isSelected, .isButton] : .isButton)
    }
}
