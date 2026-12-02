// The one generic view per node (react-lang Renderer's RenderNode): it reads the node's content,
// builds the component's context, runs the component's view closure, and then tells an attached
// observer what that render used. Part nodes draw nothing here (their parent draws them).
import SwiftUI

struct NodeHost: View {
    let node: Node
    @Environment(OpenUISession.self) private var session
    @Environment(\.openUIRenderObserver) private var observer
    @Environment(\.openUIFormScope) private var formScope

    var body: some View {
        _ = node.content
        return content
            .openUILayoutProbe(node.kind == .view && observer?.observesLayout == true, OpenUINodeID(raw: node.id), .box)
            .onAppear {
                if node.kind != .part { observer?.didMount(OpenUINodeInfo(node)) }
            }
            .onDisappear {
                if node.kind != .part { observer?.didUnmount(OpenUINodeInfo(node)) }
            }
    }

    private var content: AnyView {
        switch node.kind {
        case .view:
            // Before the view reads its fields or presses: they belong to the form it is drawn in.
            node.drawnFormScope = formScope
            let collector = observer == nil ? nil : RenderCollector()
            let reports = LimitReports()
            let context = OpenUIComponentContext(node: node, session: session, collector: collector, reports: reports)
            var view = node.definition?.view?(context) ?? AnyView(EmptyView())
            // OpenUIRender in the view finds the components of a value among this node's children.
            view = AnyView(view.environment(\.openUIRenderParent, RenderParent(node: node, session: session)))
            session.componentReported(node, reports.errors)
            if let observer, let collector {
                observer.didRender(OpenUIRenderedNode(info: OpenUINodeInfo(node), presses: collector.presses))
            }
            return view
        case .part:
            return AnyView(Color.clear.frame(width: 0, height: 0))
        }
    }
}
