// Form: upstream's lib/Form over components/Form. A form scope (the runtime's OpenUIForm, react's
// FormValidationContext and FormNameContext providers) named by its statement, around a column of
// its children 24 points apart (the field gap), whose closing action (a last Button, or a last Row
// holding one) sits 40 points under the fields (the action gap). The fields inside store their
// values in the form and register their rules; a send inside checks the fields on screen first and
// carries the form's values.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

/// Groups fields; their values go with any @ToAssistant inside, once every field's rules pass.
@OpenUIName("Form")
@OpenUIComponent
struct OIUForm: View {
    var children: [OIUNode]
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme
    /// The name of a Form written inline (upstream's `statementId ?? useId()`): its own, so two
    /// inline Forms keep separate values.
    @State private var generatedName = OIUFieldName.generated()

    var body: some View {
        OpenUIForm(statementId ?? generatedName) { _ in
            LayoutContainer(props: PanelProps(kind: .form, children: children, gap: theme.fieldGap / 4))
        }
    }
}
