// react-lang `renderNode(value)` for any value a component holds (Renderer.tsx renderDeep): a
// component draws as itself, a string, number or boolean as text, an array as each of its items,
// null and plain objects as nothing.
import SwiftUI

/// Draws any value as react-lang's `renderNode(value)` does: a component the model wrote draws as
/// that component (a child node with its own identity, error reports and streaming, as any child);
/// a string, number or boolean draws as body text (`3`, `true`); an array draws each item in order
/// (nested arrays in place); null and plain objects draw nothing. Put it in a layout: each item is
/// one subview.
///
/// Only components the model wrote in this component's props are drawn. Data shaped like one (a
/// tool result `{type: "element", typeName: ...}`, a value built by the app) stays data and draws
/// nothing.
@MainActor
public struct OpenUIRender: View {
    let value: OpenUIValue
    @Environment(\.openUIRenderParent) private var parent

    public init(_ value: OpenUIValue) { self.value = value }

    public var body: some View {
        var entries: [OpenUIEntry] = []
        collect(value, into: &entries, depth: 0)
        return ForEach(OpenUIEntry.keyed(entries), id: \.key) { item in
            ChildEntryView(entry: item.entry)
                .environment(\.openUIStretchesToWidth, false)
        }
    }

    private func collect(_ value: OpenUIValue, into entries: inout [OpenUIEntry], depth: Int) {
        guard depth < OpenUILimits.nestingLimit else { return }
        switch value.kind {
        case .string, .number, .bool:
            entries.append(.scalar(value))
        case .array(let items):
            for item in items.items { collect(item, into: &entries, depth: depth + 1) }
        case .element(let element):
            if let parent, let node = parent.child(of: element) {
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

    /// The child node made from `element` (by identity), also under the parts this view draws.
    @MainActor
    func child(of element: OpenUIElement) -> Node? {
        _ = node.content
        var stack: [(Node, Int)] = [(node, 0)]
        while let (n, depth) = stack.popLast() {
            for child in n.children.values {
                if child.element === element { return child }
                if child.kind == .part, depth < OpenUILimits.nestingLimit { stack.append((child, depth + 1)) }
            }
        }
        return nil
    }
}

extension EnvironmentValues {
    @Entry var openUIRenderParent: RenderParent? = nil
}
