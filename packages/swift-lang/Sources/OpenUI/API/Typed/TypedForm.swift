// A form drawn by a typed component: react-ui genui-lib/Form (FormNameContext and
// FormValidationContext providers from react-lang's useCreateFormValidation) around the fields,
// and its primary Button's `triggerAction(label, formName, action)` after validation.
import SwiftUI

/// Opens a form around `content`, as react-ui's Form does: the fields drawn inside (built-in
/// inputs, your `OpenUIFormField`s, child components) store their values in the form's entry
/// under `name` and register with its validation; `form.submit(label, action)` validates them
/// and then runs the action.
///
/// ```swift
/// /// Book a seat.
/// @OpenUIComponent
/// struct BookingForm: View {
///     var name: String
///     var fields: [SeatPicker]
///     var onSubmit: OpenUIActionPlan?
///     var body: some View {
///         OpenUIForm(name) { form in
///             ForEach(fields.indices, id: \.self) { fields[$0] }
///             Button("Book") { form.submit("Book", onSubmit) }
///         }
///     }
/// }
/// ```
///
/// - The form is what `content` draws, nothing else: a field drawn outside the block is not in it,
///   and several `OpenUIForm`s in one component are separate forms. Presses inside (`form.submit`,
///   `@Environment(\.openUITrigger)`, built-in Buttons) carry the form's name and state.
/// - A form inside another form is its own form (react: the nearest provider wins).
/// - When the form leaves the screen, its validation messages go.
/// - Outside a message (a `#Preview`) it draws `content`, and `submit` runs the action's preview
///   handler (`OpenUIActionPlan { ... }`).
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
        let _ = scope.drawn(name: name)
        let inner = trigger.inForm(scope)
        content(OpenUIFormScope(name: name, trigger: inner))
            .environment(\.openUIFormScope, scope)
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

    /// react-ui's primary Button in a Form: validates the fields of this form on screen and stops
    /// when one fails; then runs `action`, or with no action (the model wrote none) continues the
    /// conversation with `label`. The press carries the form's name and state. Ignored while the
    /// message streams. The same as `trigger(label, action, validateForm: true)` inside the form.
    /// Outside a message (a `#Preview`) it runs the action's preview handler.
    public func submit(_ label: String, _ action: OpenUIActionPlan?) {
        trigger(label, action, validateForm: true)
    }
}
