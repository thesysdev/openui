// Input: upstream's lib/Input over react-components' large Input in the kit's Field. A SwiftUI text
// field in the field look. A number field keeps what is typed ("1." or "-") as a draft until it
// parses, stores the number, and null when emptied; leaving the field ends the draft and checks the
// field's rules (upstream's onBlur).
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

enum OIUInputType: String, OpenUIChoice {
    case text, number
}

/// Text or number field; a number field stores numbers, and null when emptied.
@OpenUIName("Input")
@OpenUIComponent
struct OIUInput: View {
    @OpenUIBinding var value: OIUInputValue
    var label: String?
    var type: OIUInputType?
    var placeholder: String?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.openUIFormName) private var formName
    @State private var generatedName = OIUFieldName.generated()
    @State private var draft: String? = nil

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        let numeric = type == .number
        OpenUIFormField(name, value: $value, rules: rules?.openUIRules) { field in
            OIUField(label: label, required: rules.marksRequired(inForm: formName != nil), error: field.error) {
                OIUTextEditor(
                    text: Binding(
                        get: { draft ?? field.value.text },
                        set: { text in
                            // The field hands its text back as it ends editing: no edit, so the
                            // error leaving it showed stays.
                            guard field.enabled, text != (draft ?? field.value.text) else { return }
                            guard numeric else {
                                field.value = .text(text)
                                return
                            }
                            draft = text
                            if let next = Self.number(text) { field.value = next }
                        }),
                    placeholder: placeholder ?? "", label: label, rows: nil, numeric: numeric,
                    invalid: field.error != nil, enabled: field.enabled,
                    focusChanged: { focused in
                        guard !focused else { return }
                        draft = nil
                        field.focusChanged(false)
                    })
            }
        }
    }

    /// What a number field stores for its text: null when blank, the number `Number()` reads once
    /// commas are removed, or nothing (the draft stays) while it does not parse to a finite number.
    static func number(_ text: String) -> OIUInputValue? {
        if JSWhitespace.trim(text).isEmpty { return .empty }
        let withoutCommas = text.replacingOccurrences(of: ",", with: "")
        if JSWhitespace.trim(withoutCommas).isEmpty { return .number(0) }
        return OIUFn.toNum(.string(withoutCommas)).map { .number($0) }
    }
}

/// The text control of Input and TextArea: a single-line field, or an editor of `rows` lines that
/// scrolls inside its height.
struct OIUTextEditor: View {
    @Binding var text: String
    let placeholder: String
    let label: String?
    /// TextArea's rows; nil for a single line.
    let rows: Int?
    var numeric = false
    let invalid: Bool
    let enabled: Bool
    let focusChanged: (Bool) -> Void
    @FocusState private var focused: Bool
    @Environment(\.intelligentTheme) private var theme

    /// react-components' body line height: 16 points at 1.5.
    static let lineHeight: CGFloat = 24

    var body: some View {
        let state = OIUFieldState(focused: focused && enabled, invalid: invalid, enabled: enabled)
        let ink = enabled ? theme.ink : theme.ink.mixedWithTransparent(0.2)
        Group {
            if let rows {
                TextEditor(text: $text)
                    .scrollContentBackground(.hidden)
                    .font(OIUFieldBox.font)
                    .layoutLineHeight(Self.lineHeight, size: 16)
                    .overlay(alignment: .topLeading) {
                        if text.isEmpty {
                            Text(verbatim: placeholder)
                                .foregroundStyle(theme.ink.mixedWithTransparent(0.6).color)
                                .padding(.leading, Self.editorInset)
                                .allowsHitTesting(false)
                        }
                    }
                    .padding(.horizontal, -Self.editorInset)
                    .oiuFieldBox(state, theme: theme, height: CGFloat(rows) * Self.lineHeight + 2 * OIUFieldBox.verticalPadding + 2)
            } else {
                TextField(text: $text, prompt: Text(verbatim: placeholder).foregroundStyle(theme.ink.mixedWithTransparent(0.6).color)) {
                    Text(verbatim: label ?? placeholder)
                }
                .textFieldStyle(.plain)
                .lineLimit(1)
                #if os(iOS)
                .keyboardType(numeric ? .decimalPad : .default)
                #endif
                .oiuFieldBox(state, theme: theme)
                // A press anywhere in the box, its padding too, puts the caret in the field.
                .simultaneousGesture(TapGesture().onEnded { if enabled { focused = true } })
            }
        }
        .foregroundStyle(ink.color)
        .tint(theme.ink.color)
        .focused($focused)
        .disabled(!enabled)
        .autocorrectionDisabled()
        .onChange(of: focused) { _, now in focusChanged(now) }
        .onChange(of: enabled) { _, now in if !now { focused = false } }
        .accessibilityLabel(Text(verbatim: label ?? placeholder))
        #if os(iOS)
        // The number pad and a multi-line editor have no key that closes the keyboard.
        .toolbar {
            if focused, numeric || rows != nil {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { focused = false }
                }
            }
        }
        #endif
    }

    /// The editor's own line-fragment inset, which the field's padding replaces.
    private static let editorInset: CGFloat = 5
}
