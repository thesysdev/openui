// The one generic view per node (react-lang Renderer's RenderNode): it reads the node's content,
// builds the component's context, runs the component's view closure, and then tells an attached
// observer what that render used. Part nodes draw nothing here (their parent draws them).
import SwiftUI

struct NodeHost: View {
    let node: Node
    /// Passed in, not read from the environment: SwiftUI does not carry the environment into content
    /// it hosts on its own (`ImageRenderer`, a hosting view a component makes), and a child drawn
    /// there must still draw.
    let session: OpenUISession
    @Environment(\.openUIRenderObserver) private var observer
    @Environment(\.openUIFormScope) private var formScope

    var body: some View {
        let _ = node.content
        if session.isActive {
            liveContent
        } else {
            content
        }
    }

    private var liveContent: some View {
        content
            .openUILayoutProbe(node.kind == .view && observer?.observesLayout == true, OpenUINodeID(raw: node.id), .box)
            .onAppear {
                if node.kind != .part { observer?.didMount(OpenUINodeInfo(node)) }
            }
            .onDisappear {
                if node.kind != .part { observer?.didUnmount(OpenUINodeInfo(node)) }
            }
    }

    /// The component's view, type-erased once (each node keeps one definition, so the erased type
    /// never changes and SwiftUI diffs inside it).
    @ViewBuilder
    private var content: some View {
        switch node.kind {
        case .view:
            render()
                // OpenUIRender in the view finds the components of a value among this node's children.
                .environment(\.openUIRenderParent, RenderParent(node: node, session: session))
                .environment(\.openUIHostedNode, ObjectIdentifier(node))
        case .part:
            Color.clear.frame(width: 0, height: 0)
        }
    }

    private func render() -> AnyView {
        // Before the view reads its fields or presses: they belong to the form it is drawn in.
        if session.isActive { node.drawnFormScope = formScope }
        let collector = observer == nil ? nil : RenderCollector()
        let reports = ComponentReports()
        let context = OpenUIComponentContext(node: node, session: session, collector: collector, reports: reports)
        let view = node.definition?.view?(context) ?? AnyView(EmptyView())
        if session.isActive { session.componentReported(node, reports.errors) }
        if let observer, let collector {
            observer.didRender(OpenUIRenderedNode(info: OpenUINodeInfo(node), presses: collector.presses))
        }
        return view
    }
}
