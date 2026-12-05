// Checkbox: upstream's lib/Checkbox over components/Checkbox (react-components' CheckBoxItem with
// the kit's look, checkbox.styles.ts): a 17-point box (3-point radius, a muted border; checked, ink
// with react-components' tick on ink) 9 points before its label (16/1.5), at least 28 tall. With
// lineThrough a checked label is struck through and muted. A press anywhere on the row toggles it.
// Its field error sits 6 points under it.
import OpenUI
import SwiftUI

/// lineThrough strikes the label when checked, for to-do lists. rules takes only required.
@OpenUIName("Checkbox")
@OpenUIComponent
struct OIUCheckbox: View {
    @OpenUIBinding var checked: Bool
    var label: String
    var lineThrough: Bool?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        OpenUIFormField(name, value: $checked, rules: rules?.openUIRules) { field in
            let checked = field.value
            let done = lineThrough == true && checked
            VStack(alignment: .leading, spacing: 6) {
                Button {
                    if field.enabled { field.value = !checked }
                } label: {
                    HStack(alignment: .center, spacing: 9) {
                        CheckboxBox(checked: checked, theme: theme)
                        Text(verbatim: label)
                            .font(OIUFieldBox.font)
                            .tracking(-0.16)
                            .oiuLineHeight(24, size: 16)
                            .strikethrough(done)
                            .foregroundStyle((done ? theme.muted : theme.ink).color)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(minHeight: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(!field.enabled)
                .accessibilityLabel(Text(verbatim: label))
                .accessibilityValue(Text(verbatim: checked ? "checked" : "unchecked"))
                .accessibilityAddTraits(checked ? .isSelected : [])
                OIUFieldError(error: field.error)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// The box: its border, and on ink the 10 by 8 tick (`M9 1L3.5 6.5L1 4`, 1.5 wide).
private struct CheckboxBox: View {
    let checked: Bool
    let theme: IntelligentTheme

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 3, style: .circular)
        ZStack {
            if checked { shape.fill(theme.ink.color) }
            shape.strokeBorder((checked ? theme.ink : theme.muted).color, lineWidth: 1)
            if checked {
                Canvas { context, size in
                    context.translateBy(x: (size.width - 10) / 2, y: (size.height - 8) / 2)
                    var tick = Path()
                    tick.move(to: CGPoint(x: 9, y: 1))
                    tick.addLine(to: CGPoint(x: 3.5, y: 6.5))
                    tick.addLine(to: CGPoint(x: 1, y: 4))
                    context.stroke(tick, with: .color(theme.onInk.color),
                                   style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
                }
            }
        }
        .frame(width: 17, height: 17)
        .accessibilityHidden(true)
    }
}
