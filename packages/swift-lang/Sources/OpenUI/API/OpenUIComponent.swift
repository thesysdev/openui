// react-lang library.ts `defineComponent({name, props, description, component})`: one component
// definition. Apps make them with `@OpenUIComponent` / `@OpenUIModel` (`_typedComponent`,
// `_typedModel`). The builder form (a view closure over `OpenUIComponentContext`, parts and roles)
// is OpenUI's own component libraries' SPI (`@_spi(OpenUIBuilder) import OpenUI`), not app API.
import SwiftUI

/// One component the model may use: its name, props (in positional order), role and view. What
/// `@OpenUIComponent` and `@OpenUIModel` expand to; not for apps.
@_documentation(visibility: internal)
public struct OpenUIComponentDefinition: Sendable {
    public let name: String
    public let description: String
    public let props: [OpenUIProp]
    @_spi(OpenUIBuilder) public let role: OpenUIComponentRole
    /// nil for a part: its parent draws it from `context.parts(...)`.
    let view: (@MainActor @Sendable (OpenUIComponentContext) -> AnyView)?

    /// A component with its own view. The view receives the evaluated props through `context`;
    /// call `context.press`, `context.parts` and the other context reads inside this closure (not in
    /// a nested view's `body`), so the renderer knows what the view used.
    /// - `disablesWhileStreaming`: the renderer disables the view's controls while the message
    ///   streams (`.disabled`, read by controls as `@Environment(\.isEnabled)`), so the view does
    ///   not check `context.isStreaming` itself. `@OpenUIComponent` views always do this.
    @_spi(OpenUIBuilder) public init<V: View>(name: String, description: String = "", props: [OpenUIProp],
                         role: OpenUIComponentRole = .standalone, disablesWhileStreaming: Bool = false,
                         @ViewBuilder view: @escaping @MainActor @Sendable (OpenUIComponentContext) -> V) {
        self.name = name; self.description = description; self.props = props; self.role = role
        if disablesWhileStreaming {
            self.view = { ctx in AnyView(view(ctx).disabled(ctx.isStreaming)) }
        } else {
            self.view = { AnyView(view($0)) }
        }
    }

    /// A sub-component its parent draws (react-ui's ListItem, Col, chart Series): it has props and
    /// appears in the tree, but no view of its own.
    @_spi(OpenUIBuilder) public static func part(name: String, description: String = "", props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, description: description, props: props, role: .part, view: nil)
    }

    /// The definition of an `@OpenUIComponent` view (what the macro expands to): `T` made from each
    /// element's props, its controls disabled while the message streams.
    @_documentation(visibility: internal)
    public static func _typedComponent<T: OpenUIComponentType & View>(_ type: T.Type, name: String, description: String = "",
                                                                    props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, description: description, props: props, disablesWhileStreaming: true) { context in
            context._typedView { T(openUI: $0) }
        }
    }

    /// The definition of an `@OpenUIModel` struct (what the macro expands to): a component with no
    /// view, read by its parent through a prop of its type.
    @_documentation(visibility: internal)
    public static func _typedModel(name: String, description: String = "", props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, description: description, props: props, role: .part, view: nil)
    }

    init(name: String, description: String, props: [OpenUIProp], role: OpenUIComponentRole,
         view: (@MainActor @Sendable (OpenUIComponentContext) -> AnyView)?) {
        self.name = name; self.description = description; self.props = props; self.role = role
        self.view = view
    }
}

/// What the runtime does for a component (the runtime never looks at component names).
@_spi(OpenUIBuilder) public enum OpenUIComponentRole: Sendable, Equatable {
    /// Draws itself from its props.
    case standalone
    /// Drawn by its parent (no view of its own).
    case part
    /// Opens a form scope for its subtree (react-ui Form): fields inside register with it, and
    /// events from presses inside carry its name, read from `nameProp`.
    case formScope(nameProp: String)
    /// A form field (react-ui Input): `nameProp` names it, `valueProp` (when it has one) may bind
    /// it to a `$variable`, `rulesProp` holds its validation rules. Its view reads `context.field`.
    /// A field with no value prop (react-ui Chips, OptionCards) keeps its value only under its name.
    case formField(nameProp: String, valueProp: String? = nil, rulesProp: String? = nil)
}
