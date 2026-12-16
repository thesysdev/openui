// react-lang `renderNode(value)` for a prop's entries: components draw themselves (keyed by node
// identity), scalars draw as plain text.
import SwiftUI

/// A prop's children, one entry per item the model wrote (react-lang hands an `any[]` prop over as
/// written): a component, or any other value (`.scalar`: text, or null, a plain object or a nested
/// array, which draw as react-lang `renderNode` draws them). Put it in a layout; each entry is one subview.
@MainActor
public struct OpenUIChildren: View {
    let entries: [OpenUIEntry]

    public init(_ entries: [OpenUIEntry]) { self.entries = entries }

    public var body: some View {
        ForEach(OpenUIEntry.keyed(entries), id: \.key) { item in
            ChildEntryView(entry: item.entry)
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
