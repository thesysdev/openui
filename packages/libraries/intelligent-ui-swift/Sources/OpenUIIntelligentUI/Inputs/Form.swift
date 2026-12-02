// Form: upstream's lib/Form over components/Form. A form scope (the runtime's OpenUIForm, react's
// FormValidationContext and FormNameContext providers) named by its statement, around a column of
// its children 24 points apart (the field gap), whose closing action (a last Button, or a last Row
// holding one) sits 40 points under the fields (the action gap). The fields inside store their
// values in the form and register their rules; a send inside checks the fields on screen first and
// carries the form's values.
import OpenUI
import SwiftUI

/// Groups fields; their values go with any @ToAssistant inside, once every field's rules pass.
@OpenUIName("Form")
@OpenUIComponent
struct OIUForm: View {
    var children: [OIUNode]
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme

    var body: some View {
        OpenUIForm(statementId ?? "form") { _ in
            LayoutContainer(props: PanelProps(kind: .form, children: children, gap: theme.fieldGap / 4))
                .environment(\.insideIntelligentForm, true)
        }
    }
}
