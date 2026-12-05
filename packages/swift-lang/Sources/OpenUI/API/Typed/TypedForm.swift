// react-ui Form (react-lang FormNameContext + useCreateFormValidation) for typed components.
import SwiftUI

/// A form around `content` (react-ui Form): fields and presses drawn inside belong to it;
/// `form.submit(label, action)` validates its registered fields (views alive, off screen included), then runs the action.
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
        // State is keyed by the form's name (react-lang `formState[name]`), not by where the form is
        // drawn: an edit that adds or reorders forms keeps each one's values; a renamed form starts
        // empty and its old entry stays, as react-lang.
        let _ = scope.drawn(name: name)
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
    /// An `OpenUIForm` drew with `name`.
    func drawn(name: String) {
        self.name = name
        removed = false
    }
}

/// The form `OpenUIForm` gives its content.
@MainActor
public struct OpenUIFormScope {
    /// The form's name (its entry in the message state).
    public let name: String
    let trigger: OpenUITrigger

    /// react-ui's primary Button in a Form: validates the registered fields of this form and stops
    /// when one fails; then runs `action`, or with no action (the model wrote none) continues the
    /// conversation with `label`. The press carries the form's name and state (also while
    /// the message streams, as react-lang). The same as `trigger(label, action, validateForm: true)` inside the form.
    /// Outside a message (a `#Preview`) it runs the action's preview handler.
    public func submit(_ label: String, _ action: OpenUIActionPlan?) {
        trigger(label, action, validateForm: true)
    }
}
