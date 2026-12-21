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
        var budget = OpenUILimits.nodes
        collect(value, into: &entries, seen: &seen, budget: &budget, depth: 0)
        return ForEach(OpenUIEntry.keyed(entries), id: \.key) { item in
            ChildEntryView(entry: item.entry)
        }
    }

    /// At most `OpenUILimits.nodes` values are visited: a value shared many times (`s1 = [s0, s0]`)
    /// can stand for exponentially many (the tree's walk of the same prop reported the cut).
    private func collect(_ value: OpenUIValue, into entries: inout [OpenUIEntry], seen: inout [ObjectIdentifier: Int],
                         budget: inout Int, depth: Int) {
        guard depth < OpenUILimits.nestingLimit, budget > 0 else { return }
        budget -= 1
        switch value.kind {
        case .string, .number, .bool:
            entries.append(.scalar(value))
        case .array(let items):
            for item in items.items where budget > 0 { collect(item, into: &entries, seen: &seen, budget: &budget, depth: depth + 1) }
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
            let relevant = n.children.filter { $0.value.element === element || $0.value.kind == .part }
            for (_, child) in relevant.sorted(by: { $0.key.precedes($1.key) }) {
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
