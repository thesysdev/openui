// The library's scroll views start at their top leading corner, whatever the host says. A chat
// list that opens at its newest message sets `.defaultScrollAnchor(.bottom)`, the point (0.5, 1),
// and SwiftUI hands that anchor to every scroll view inside the list: a wide table, a code block
// or a carousel then first drew scrolled to its middle, and an option list to its end.
import SwiftUI

/// `ScrollView` with its own default anchor, the top leading corner.
@_spi(OpenUIIntelligentUIParts) public struct OIUScrollView<Content: View>: View {
    private let axes: Axis.Set
    private let showsIndicators: Bool
    private let content: Content

    public init(_ axes: Axis.Set, showsIndicators: Bool = true, @ViewBuilder content: () -> Content) {
        self.axes = axes
        self.showsIndicators = showsIndicators
        self.content = content()
    }

    public var body: some View {
        ScrollView(axes, showsIndicators: showsIndicators) { content }
            .defaultScrollAnchor(.topLeading)
    }
}
