// TextArea: upstream's lib/TextArea over react-components' TextArea in the kit's Field, in the
// field look. A SwiftUI text editor `rows` lines tall (2 to 20, 3 by default) that scrolls inside.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

/// Multi-line text field; rows is 2 to 20 (default 3).
@OpenUIName("TextArea")
@OpenUIComponent
struct OIUTextArea: View {
    @OpenUIBinding var value: String
    var label: String?
    var placeholder: String?
    var rows: Double?
    var rules: OIURules?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.openUIFormName) private var formName
    @State private var generatedName = OIUFieldName.generated()

    /// `Math.min(20, Math.max(2, Math.round(rows ?? 3)))`; 3 for a count that is not finite.
    static func lines(_ rows: Double?) -> Int {
        let count = rows ?? 3
        return count.isFinite ? Int(min(20, max(2, OIUFn.jsRound(count)))) : 3
    }

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        OpenUIFormField(name, value: $value, rules: rules?.openUIRules) { field in
            OIUField(label: label, required: rules.marksRequired(inForm: formName != nil), error: field.error) {
                OIUTextEditor(
                    text: Binding(get: { field.value }, set: { if field.enabled, $0 != field.value { field.value = $0 } }),
                    placeholder: placeholder ?? "", label: label, rows: Self.lines(rows),
                    invalid: field.error != nil, enabled: field.enabled,
                    focusChanged: { focused in if !focused { field.focusChanged(false) } })
            }
        }
    }
}
