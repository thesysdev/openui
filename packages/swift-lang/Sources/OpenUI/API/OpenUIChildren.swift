// react-lang `renderNode(value)` for a prop's entries: components draw themselves (keyed by node
// identity), scalars draw as plain text.
import SwiftUI

/// A prop's children, in order. Put it in a layout; each entry is one subview.
@MainActor
public struct OpenUIChildren: View {
    let entries: [OpenUIEntry]
    /// The prop's items as the model wrote them (react-lang `props.children`): every top-level item
    /// in order, nulls, plain objects and nested arrays included, a component as its element value
    /// (draw one with `OpenUIRender`). Drawing (this view and its entries) leaves out nulls and
    /// objects and walks nested arrays in place, as react-lang `renderNode`. Empty for children
    /// made with `init(_:)`.
    public let values: [OpenUIValue]

    public init(_ entries: [OpenUIEntry]) { self.entries = entries; values = [] }

    init(_ entries: [OpenUIEntry], values: [OpenUIValue]) { self.entries = entries; self.values = values }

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
