// react-ui components that render nothing (`return null`: a closed Modal, empty Tabs): a view that
// keeps the component's lifecycle (it appears, so the node is mounted and observed) but draws no
// box, so the renderer's flex rows and columns leave it out and add no gap for it.
import SwiftUI

/// "No box": return it from a component's view when the component draws nothing (react's `null`).
/// The renderer's column and row layouts skip it (no gap). A placeholder that reserves space is a
/// different thing: draw a sized view for that.
///
/// ```swift
/// OpenUIComponentDefinition(name: "Modal", props: [...]) { ctx in
///     if ctx.bool("open") == true { ModalView(ctx: ctx) } else { OpenUIEmpty() }
/// }
/// ```
public struct OpenUIEmpty: View {
    public init() {}

    public var body: some View {
        Color.clear
            .frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .layoutValue(key: NoBox.self, value: true)
    }
}
