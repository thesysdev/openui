// react-lang's ComponentRenderProps (`props`, `renderNode`): what an `@OpenUIComponent` expansion
// reads its props through. Every accessor is total: a missing or mistyped prop reads nil.
import SwiftUI

/// The element an `@OpenUIComponent` is made from. Reads made here register what the view depends
/// on, so it redraws only when those change. Used by macro expansions; not for apps.
@MainActor
@_documentation(visibility: internal)
public struct OpenUIComponentContext {
    let node: Node
    let session: OpenUISession
    let collector: RenderCollector?
    /// The warnings the view reported while rendering (shared with its parts' contexts).
    let reports: ComponentReports?

    init(node: Node, session: OpenUISession, collector: RenderCollector?, reports: ComponentReports? = nil) {
        self.node = node; self.session = session; self.collector = collector; self.reports = reports
    }

    /// The component's name.
    var typeName: String { node.typeName }


    // MARK: Props

    /// A prop's evaluated value; a `$binding` reads its variable. Null when absent (and for an
    /// explicit null: tell them apart with `has(_:)`). A change inside one of the prop's child
    /// components redraws this view too (react re-renders the parent with the child's new props).
    func value(_ prop: String) -> OpenUIValue {
        _ = node.content
        for group in node.slot(prop) ?? [] { for case .child(let n) in group { _ = n.content } }
        guard let v = node.values[prop] else { return .null }
        if case .binding(let b) = v.kind { return session.values.read(b.target) ?? .null }
        return v
    }

    /// An action prop.
    func action(_ prop: String) -> OpenUIActionPlanValue? {
        if case .action(let plan) = value(prop).kind { return plan }
        return nil
    }

    /// Whether the model passed the prop, an explicit `null` included (react's `"id" in props`).
    /// A prop with a declared default counts as passed (lang-core fills it in).
    func has(_ prop: String) -> Bool {
        _ = node.content
        return node.has(prop)
    }

    // MARK: Children

    /// react-lang `renderNode(props[prop])`: the prop's components and scalars, drawn in order.
    func children(_ prop: String) -> OpenUIChildren {
        // One entry per top-level item as written: a component as its child, anything else as its value.
        guard let slot = node.slot(prop) else { return OpenUIChildren([]) }
        let v = value(prop)
        let written = v.arrayValue ?? [v]
        let session = self.session
        return OpenUIChildren(zip(slot, written).map { group, item in
            if case .element = item.kind, group.count == 1, case .child(let n) = group[0] {
                return .child(OpenUIChild(node: n, session: session))
            }
            return .scalar(item)
        })
    }

    /// The prop's components and scalars in order (nested arrays flattened; null and objects left out).
    func entries(_ prop: String) -> [OpenUIEntry] { items(prop).flatMap { $0 } }

    /// The prop's entries grouped by top-level item: one group per array element (empty for a null),
    /// or one group for a single component. Use it to keep rows aligned (table cells, list rows).
    func items(_ prop: String) -> [[OpenUIEntry]] {
        guard let slot = node.slot(prop) else { return [] }
        let session = self.session
        return slot.map { group in group.compactMap { OpenUIEntry($0, session: session) } }
    }

    /// The first component in a prop.
    func child(_ prop: String) -> OpenUIChild? {
        for case .child(let c) in entries(prop) { return c }
        return nil
    }

    /// The components and scalars held in a plain-object prop at a dotted path (a union case inside
    /// an object field), in order.
    func children(at path: String) -> OpenUIChildren {
        if !path.contains(".") { return children(path) }
        _ = node.content
        let session = self.session
        return OpenUIChildren((node.content.objectSlot(path) ?? []).compactMap { OpenUIEntry($0, session: session) })
    }

    // MARK: Runtime state

    /// react-lang `useIsStreaming`: the message is still arriving (disable controls).
    var isStreaming: Bool { session.isStreaming }

    /// react-lang `useIsQueryLoading` and the query errors.
    var query: OpenUIQueryState { session.query }
}

/// One entry of a prop that holds components: a component, or another value as written (a string,
/// number or boolean drawn as text; in an `any[]` prop also null, a plain object or a nested array).
public enum OpenUIEntry {
    case scalar(OpenUIValue)
    case child(OpenUIChild)

    /// The item as written when it is not a component (Kotlin `OpenUIChild.value`); nil for a component.
    public var value: OpenUIValue? {
        if case .scalar(let v) = self { return v }
        return nil
    }

    /// Stable `ForEach` keys for a list of entries: a component by its node identity (it keeps its
    /// state while the list streams), a scalar by its position.
    @MainActor
    static func keyed(_ entries: [OpenUIEntry]) -> [(key: Int, entry: OpenUIEntry)] {
        entries.enumerated().map { i, entry in
            if case .child(let c) = entry { return (c.node.key, entry) }
            return (-(i + 1), entry)
        }
    }

    @MainActor
    init?(_ entry: SlotEntry, session: OpenUISession?) {
        switch entry {
        case .scalar(let v): self = .scalar(v)
        case .child(let n): self = .child(OpenUIChild(node: n, session: session))
        case .other: return nil
        }
    }
}

/// A child component: put it in your view to draw it.
@MainActor
public struct OpenUIChild: View {
    let node: Node
    let session: OpenUISession?

    init(node: Node, session: OpenUISession?) {
        self.node = node; self.session = session
    }

    /// The component's name.
    public var typeName: String { node.typeName }

    /// The child as the typed component `T` when it is one (react's `child.props` read by type, an
    /// OIU Popover's rewrite of its children): `if let tab = child.component(TabItem.self) { tab.label }`.
    /// nil for another component, while a required prop is missing, and outside a message.
    public func component<T: OpenUIComponentType>(_ type: T.Type) -> T? {
        guard let session, node.typeName == T.openUIComponentName else { return nil }
        return T.openUIMake(OpenUIComponentContext(node: node, session: session, collector: nil))
    }

    /// The component instance's identity (stable while the message streams).
    var nodeID: OpenUINodeID { OpenUINodeID(raw: node.id) }

    /// Keyed by the node, so a different node in the same place is a different view (mount/unmount).
    public var body: some View {
        if let session { NodeHost(node: node, session: session).id(node.key) }
    }
}

/// A control's press (react-lang `triggerAction` bound to one control).
@MainActor
public struct OpenUIPress {
    /// The visible label (a button's label, a list row's title).
    public let label: String
    let run: @MainActor () -> Void
    /// What a host needs to deliver this press out of process; nil for a view-local press.
    let request: (@MainActor () -> OpenUIPressRequest?)?
    init(label: String, request: (@MainActor () -> OpenUIPressRequest?)? = nil, action: @escaping @MainActor () -> Void) {
        self.label = label
        self.request = request
        run = action
    }
    public init(local label: String = "", _ run: @escaping @MainActor () -> Void) { self.init(label: label, action: run) }
    public static var none: OpenUIPress { OpenUIPress(local: "") {} }
    public func callAsFunction() { run() }
}

/// What one view's closure registered while it ran (only collected when an observer is attached).
@MainActor
final class RenderCollector {
    var presses: [OpenUIPress] = []
}

extension OpenUIComponentContext {
    /// This component instance's identity (layout instrumentation, `ForEach` ids).
    var nodeID: OpenUINodeID { OpenUINodeID(raw: node.id) }
}
