// Select: upstream's lib/Select over react-components' Select (a Radix listbox) in the kit's Field.
// The trigger is a button in the field look showing the chosen option's label, or the placeholder
// ("Choose…") in the secondary ink, with a chevron that turns while the menu is open. The menu is a
// small panel anchored to it (a popover, never a sheet) listing the options, the chosen one ticked;
// picking one stores its value and closes the menu.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

/// Dropdown, for long option lists.
@OpenUIName("Select")
@OpenUIComponent
struct OIUSelect: View {
    @OpenUIBinding var value: String
    var options: [OIUOption]
    var label: String?
    var placeholder: String?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.openUIFormName) private var formName
    @Environment(\.intelligentTheme) private var theme
    @State private var generatedName = OIUFieldName.generated()
    @State private var open = false
    @State private var hovered = false

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        let items = options.map(\.item)
        OpenUIFormField(name, value: $value, rules: rules?.openUIRules) { field in
            let chosen = items.first { $0.value == field.value }
            OIUField(label: label, required: rules.marksRequired(inForm: formName != nil), error: field.error) {
                Button {
                    open.toggle()
                } label: {
                    HStack(spacing: 8) {
                        Text(verbatim: field.value.isEmpty ? placeholder ?? "Choose…" : chosen?.label ?? "")
                            .foregroundStyle((field.value.isEmpty ? theme.ink.mixedWithTransparent(0.6)
                                : field.enabled ? theme.ink : theme.ink.mixedWithTransparent(0.2)).color)
                            .lineLimit(1)
                            .truncationMode(.tail)
                            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                        LucideDrawing(name: "chevron-down", tint: theme.ink.mixedWithTransparent(0.6).color)?
                            .frame(width: 16, height: 16)
                            .rotationEffect(.degrees(open ? 180 : 0))
                    }
                    .oiuFieldBox(OIUFieldState(open: open, hovered: hovered && field.enabled, invalid: field.error != nil,
                                               enabled: field.enabled), theme: theme)
                }
                .buttonStyle(.plain)
                .disabled(!field.enabled)
                .onHover { hovered = $0 }
                .accessibilityLabel(Text(verbatim: label ?? placeholder ?? "Choose…"))
                .accessibilityValue(Text(verbatim: chosen?.label ?? ""))
                .popover(isPresented: $open, attachmentAnchor: .rect(.bounds), arrowEdge: OIUPanelEdge.below) {
                    OIUSelectMenu(items: items, chosen: field.value) { item in
                        open = false
                        // Radix emits "" only from its hidden native select, never from a choice.
                        guard !item.value.isEmpty, field.enabled else { return }
                        field.value = item.value
                    }
                }
                .onChange(of: field.enabled) { _, enabled in if !enabled { open = false } }
            }
        }
    }
}

/// The open menu: the options on the canvas, 16/1.5, the chosen one ticked; a long option ends in an
/// ellipsis.
private struct OIUSelectMenu: View {
    let items: [OIUOptionItem]
    let chosen: String
    let pick: (OIUOptionItem) -> Void
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let theme = IntelligentTheme.forScheme(colorScheme)
        OIUScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(items.indices, id: \.self) { index in
                    OIUSelectRow(item: items[index], selected: items[index].value == chosen, theme: theme) {
                        pick(items[index])
                    }
                }
            }
            .padding(4)
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(minWidth: 180, maxWidth: 360, maxHeight: 320)
        .fixedSize(horizontal: false, vertical: true)
        .presentationCompactAdaptation(.popover)
        .presentationBackground { theme.panelBackground(colorScheme) }
        .accessibilityElement(children: .contain)
    }
}

private struct OIUSelectRow: View {
    let item: OIUOptionItem
    let selected: Bool
    let theme: IntelligentTheme
    let pick: () -> Void
    @State private var hovered = false

    var body: some View {
        Button(action: pick) {
            HStack(spacing: 8) {
                Text(verbatim: item.label)
                    .font(OIUFieldBox.font)
                    .tracking(-0.16)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
                ZStack {
                    if selected { LucideDrawing(name: "check", tint: theme.ink.color) }
                }
                .frame(width: 16, height: 16)
            }
            .foregroundStyle(theme.ink.color)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background((hovered ? theme.hover.color : Color.clear), in: RoundedRectangle(cornerRadius: theme.radiusSm))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovered = $0 }
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
