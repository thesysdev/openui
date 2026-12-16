// react-ui components that render nothing (`return null`: a closed Modal, empty Tabs): a view that
// keeps the component's lifecycle (it appears, so the node is mounted and observed) but draws nothing.
import SwiftUI

/// What a component's view returns when it draws nothing (react's `null`).
public struct OpenUIEmpty: View {
    public init() {}

    public var body: some View {
        Color.clear
            .frame(width: 0, height: 0)
            .accessibilityHidden(true)
    }
}
