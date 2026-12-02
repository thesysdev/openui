// react-lang `renderNode(value)` for any value a component holds (Renderer.tsx renderDeep): a
// component draws as itself, a string, number or boolean as text, an array as each of its items,
// null and plain objects as nothing.
import SwiftUI

/// Draws any value as react-lang's `renderNode(value)`: a component the model wrote in this
/// component's props as itself, scalars as text, arrays item by item, null and objects as nothing.
@MainActor
public struct OpenUIRender: View {
    let value: OpenUIValue
    @Environment(\.openUIRenderParent) private var parent

    public init(_ value: OpenUIValue) { self.value = value }

    public var body: some View {
        var entries: [OpenUIEntry] = []
        var seen: [ObjectIdentifier: Int] = [:]
        collect(value, into: &entries, seen: &seen, depth: 0)
        return ForEach(OpenUIEntry.keyed(entries), id: \.key) { item in
            ChildEntryView(entry: item.entry)
        }
    }

    private func collect(_ value: OpenUIValue, into entries: inout [OpenUIEntry], seen: inout [ObjectIdentifier: Int], depth: Int) {
        guard depth < OpenUILimits.nestingLimit else { return }
        switch value.kind {
        case .string, .number, .bool:
            entries.append(.scalar(value))
        case .array(let items):
            for item in items.items { collect(item, into: &entries, seen: &seen, depth: depth + 1) }
        case .element(let element):
            // A component listed again (`[a, a]`) is its next child, by position as react's keys.
            let occurrence = seen[ObjectIdentifier(element), default: 0]
            seen[ObjectIdentifier(element)] = occurrence + 1
            if let parent, let node = parent.child(of: element, occurrence: occurrence) {
                entries.append(.child(OpenUIChild(node: node, session: parent.session)))
            }
        case .null, .object, .action, .binding:
            return
        }
    }
}

/// The component whose view is being drawn (set by its NodeHost): `OpenUIRender` finds the
/// components of a value among its children.
struct RenderParent {
    let node: Node
    let session: OpenUISession

    /// The child node made from `element` (by identity), also under the parts this view draws: its
    /// `occurrence`-th one, in prop and position order, when the element is listed more than once.
    @MainActor
    func child(of element: OpenUIElement, occurrence: Int = 0) -> Node? {
        _ = node.content
        var matches: [Node] = []
        var queue: [(Node, Int)] = [(node, 0)]
        while !queue.isEmpty {
            let (n, depth) = queue.removeFirst()
            for (_, child) in n.children.sorted(by: { ($0.key.prop, $0.key.index) < ($1.key.prop, $1.key.index) }) {
                if child.element === element { matches.append(child) }
                if child.kind == .part, depth < OpenUILimits.nestingLimit { queue.append((child, depth + 1)) }
            }
        }
        return matches.isEmpty ? nil : matches[min(occurrence, matches.count - 1)]
    }
}

extension EnvironmentValues {
    @Entry var openUIRenderParent: RenderParent? = nil
}
