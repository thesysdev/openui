// react-ui Form (react-lang FormNameContext + useCreateFormValidation) for typed components.
import SwiftUI

/// A form around `content` (react-ui Form): fields and presses drawn inside belong to it;
/// `form.submit(label, action)` validates the fields on screen, then runs the action.
public struct OpenUIForm<Content: View>: View {
    private let name: String
    private let content: (OpenUIFormScope) -> Content
    @Environment(\.openUITrigger) private var trigger
    /// This form (react: one `useCreateFormValidation` per Form instance).
    @State private var scope = FormScope(name: "")

    public init(_ name: String, @ViewBuilder content: @escaping (OpenUIFormScope) -> Content) {
        self.name = name; self.content = content
    }

    public var body: some View {
        let scope = self.scope
        let renamedFrom = scope.drawn(name: name)
        // A renamed form's old entry is dropped: its fields read the new (empty) entry and the next
        // press does not submit the old values (owner verdict l; react-lang keeps the orphan entry).
        let _ = renamedFrom.map { old in trigger.owner?.session.formRenamed(from: old) }
        let inner = trigger.inForm(scope)
        content(OpenUIFormScope(name: name, trigger: inner))
            .environment(\.openUIFormScope, scope)
            .environment(\.openUIFormNameValue, name)
            .environment(\.openUITrigger, inner)
            .onAppear { scope.removed = false }
            .onDisappear {
                scope.removed = true
                trigger.owner?.session.forms.drop(scope)
            }
    }
}

extension FormScope {
    /// An `OpenUIForm` drew with `name`. Returns the previous name when the form was renamed.
    func drawn(name: String) -> String? {
        let old = self.name
        self.name = name
        removed = false
        return old.isEmpty || old == name ? nil : old
    }
}

/// The form `OpenUIForm` gives its content.
@MainActor
public struct OpenUIFormScope {
    /// The form's name (its entry in the message state).
    public let name: String
    let trigger: OpenUITrigger

    /// react-ui's primary Button in a Form: validates the fields of this form on screen and stops
    /// when one fails; then runs `action`, or with no action (the model wrote none) continues the
    /// conversation with `label`. The press carries the form's name and state (also while
    /// the message streams, as react-lang). The same as `trigger(label, action, validateForm: true)` inside the form.
    /// Outside a message (a `#Preview`) it runs the action's preview handler.
    public func submit(_ label: String, _ action: OpenUIActionPlan?) {
        trigger(label, action, validateForm: true)
    }
}
