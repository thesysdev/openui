// react-lang `renderNode(value)` for a prop's entries: components draw themselves (keyed by node
// identity), scalars draw as plain text.
import SwiftUI

/// A prop's children, in order. Put it in a layout; each entry is one subview.
@MainActor
public struct OpenUIChildren: View {
    let entries: [OpenUIEntry]
    /// The children are in a column that stretches them to its width (CSS `align-items: stretch`).
    var stretch = false

    public init(_ entries: [OpenUIEntry]) { self.entries = entries }

    /// `stretch`: the children fill the width they are given, as in a column with CSS
    /// `align-items: stretch` (a Button widens to it; react-ui's composite card footer).
    public init(_ entries: [OpenUIEntry], stretch: Bool) {
        self.entries = entries
        self.stretch = stretch
    }

    public var body: some View {
        ForEach(OpenUIEntry.keyed(entries), id: \.key) { item in
            ChildEntryView(entry: item.entry)
                .environment(\.openUIStretchesToWidth, stretch)
        }
    }

}


/// The children as a collection, to draw them one by one or check `isEmpty`:
/// `ForEach(content.indices, id: \.self) { content[$0] }` (index identity, as React's keys).
extension OpenUIChildren: @MainActor RandomAccessCollection {
    public var startIndex: Int { 0 }
    public var endIndex: Int { entries.count }
    public subscript(position: Int) -> OpenUIEntry { entries[position] }
}

/// One entry draws itself: a component as itself, a scalar as body text.
extension OpenUIEntry: View {
    public var body: some View { ChildEntryView(entry: self) }
}
