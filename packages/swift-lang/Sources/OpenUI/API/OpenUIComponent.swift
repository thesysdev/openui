// react-lang library.ts `defineComponent({name, props, description, component})`: one component
// definition, made by `@OpenUIComponent` / `@OpenUIModel` (`_typedComponent`, `_typedModel`).
import SwiftUI

/// One component the model may use: its name, props (in positional order) and view. What
/// `@OpenUIComponent` and `@OpenUIModel` expand to; not for apps.
@_documentation(visibility: internal)
public struct OpenUIComponentDefinition: Sendable {
    let name: String
    let description: String
    let props: [OpenUIProp]
    /// nil for an `@OpenUIModel`: its parent reads it through a prop of its type.
    let view: (@MainActor @Sendable (OpenUIComponentContext) -> AnyView)?

    init(name: String, description: String = "", props: [OpenUIProp],
         view: (@MainActor @Sendable (OpenUIComponentContext) -> AnyView)?) {
        self.name = name; self.description = description; self.props = props; self.view = view
    }

    /// The definition of an `@OpenUIComponent` view (what the macro expands to): `T` made from each
    /// element's props, its controls disabled while the message streams.
    @_documentation(visibility: internal)
    public static func _typedComponent<T: OpenUIComponentType & View>(_ type: T.Type, name: String, description: String = "",
                                                                    props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, description: description, props: props) { context in
            AnyView(context._typedView { T.openUIMake($0) }.disabled(context.isStreaming))
        }
    }

    /// The definition of an `@OpenUIModel` struct (what the macro expands to): a component with no
    /// view, read by its parent through a prop of its type.
    @_documentation(visibility: internal)
    public static func _typedModel(name: String, description: String = "", props: [OpenUIProp]) -> OpenUIComponentDefinition {
        OpenUIComponentDefinition(name: name, description: description, props: props, view: nil)
    }
}
