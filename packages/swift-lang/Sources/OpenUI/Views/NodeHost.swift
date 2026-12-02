// The one generic view per node (react-lang Renderer's RenderNode): it reads the node's content,
// builds the component's context, runs the component's view closure, and then tells an attached
// observer what that render used. Part nodes draw nothing here (their parent draws them);
// placeholders draw nothing but are reported like any view.
import SwiftUI

struct NodeHost: View {
    let node: Node
    /// Props the parent replaced (`child(_:overrides:)`).
    var overrides: [String: OpenUIValue] = [:]
    @Environment(OpenUISession.self) private var session
    @Environment(\.openUIFieldLabel) private var fieldLabel
    @Environment(\.openUIRenderObserver) private var observer
    @Environment(\.openUITheme) private var theme
    @Environment(\.openUIColors) private var colors
    @Environment(\.openUIFormScope) private var formScope

    var body: some View {
        _ = node.content
        return content
            .openUILayoutProbe(node.kind == .view && observer?.observesLayout == true, OpenUINodeID(raw: node.id), .box)
            .onAppear {
                if case .formField? = node.role { session.forms.appeared(node) }
                if node.kind != .part { observer?.didMount(OpenUINodeInfo(node)) }
            }
            .onDisappear {
                if case .formField? = node.role { session.forms.disappeared(node) }
                if node.kind != .part { observer?.didUnmount(OpenUINodeInfo(node)) }
            }
    }

    private var content: AnyView {
        switch node.kind {
        case .view:
            // Before the view reads its field or presses: they belong to the form it is drawn in.
            node.drawnFormScope = formScope
            let collector = observer == nil ? nil : RenderCollector()
            let reports = LimitReports()
            let context = OpenUIComponentContext(node: node, session: session, collector: collector, theme: theme, colors: colors,
                                                 overrides: overrides, reports: reports, fieldLabel: fieldLabel)
            var view = node.definition?.view?(context) ?? AnyView(EmptyView())
            // A library Form: the views it draws are in its form (react-ui Form's providers).
            if let own = node.ownFormScope { view = AnyView(view.environment(\.openUIFormScope, own)) }
            // OpenUIRender in the view finds the components of a value among this node's children.
            view = AnyView(view.environment(\.openUIRenderParent, RenderParent(node: node, session: session)))
            session.componentReported(node, reports.errors)
            if let observer, let collector {
                observer.didRender(OpenUIRenderedNode(info: OpenUINodeInfo(node), presses: collector.presses, field: collector.field))
            }
            return view
        case .placeholder:
            observer?.didRender(OpenUIRenderedNode(info: OpenUINodeInfo(node), presses: [], field: nil))
            return AnyView(Color.clear.frame(width: 0, height: 0))
        case .part:
            return AnyView(Color.clear.frame(width: 0, height: 0))
        }
    }
}

extension EnvironmentValues {
    /// The label of the enclosing form control (react-ui FormControl): a form-field component
    /// below it reports it as its field label. Set by a library's form-control component.
    @Entry public var openUIFieldLabel: String? = nil
}
