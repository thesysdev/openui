// Native only: optional instrumentation (the render observer, used by tests). nil in production, where it
// costs nothing: no payload is built and nothing is collected. No product behaviour reads it.
import SwiftUI

/// Told what the view layer instantiated: each component view's render (after its view closure
/// ran, with the presses and field it registered), and each mount and unmount.
@MainActor
public protocol OpenUIRenderObserver: AnyObject, Sendable {
    func didRender(_ node: OpenUIRenderedNode)
    func didMount(_ node: OpenUINodeInfo)
    func didUnmount(_ node: OpenUINodeInfo)

    /// Layout instrumentation: while true, the views report where they were laid out through
    /// `didLayout`. Read in view bodies, so an `@Observable` observer can switch it on later and the
    /// views attach their reporters (no view is remounted for it). Default: false.
    var observesLayout: Bool { get }

    /// Where one view (or one part of a component's drawing) was laid out. Called after layout and
    /// whenever the frame changes; a report with a nil frame means that view left. Default: ignored.
    func didLayout(_ report: OpenUILayoutReport)
}

extension OpenUIRenderObserver {
    public var observesLayout: Bool { false }
    public func didLayout(_ report: OpenUILayoutReport) {}
}

/// One laid-out box, for layout instrumentation (`OpenUIRenderObserver.observesLayout`).
///
/// Frames are in the coordinate space named `OpenUILayoutReport.coordinateSpace`, which the
/// observer's owner sets on a view around the OpenUI view (outside it the frames are global).
/// `clips` lists, outermost first, the nodes whose `.clip` box clips this one (a table's scroll
/// box, a bar chart's scroll body): only the part inside all of them is visible.
public struct OpenUILayoutReport: Sendable {
    public static let coordinateSpace = "openui.layout"

    public enum Part: Hashable, Sendable {
        /// The component's own box.
        case box
        /// The visible box of the component's own clipping container (its scroll box).
        case clip
        /// The content inside that clipping container (wider or taller than it when it scrolls).
        case scrollContent
        /// A table's header cell for column `i`.
        case column(Int)
        /// A chart's category `i` (its row or band with the bars).
        case category(Int)
        /// A chart's legend entry `i` (an entry, not the "Show more" control).
        case legend(Int)
        /// A visible scroll control (the table's "Scroll left" = 0 and "Scroll right" = 1).
        case affordance(Int)
    }

    public let node: OpenUINodeID
    public let part: Part
    /// nil when the view left the hierarchy.
    public let frame: CGRect?
    public let clips: [OpenUINodeID]
    /// Tells apart two copies of the same view (a snapshot drawn beside the live view).
    public let probe: Int
}

extension EnvironmentValues {
    /// The render observer set with `.openUIRenderObserver(_:)` (nil: none). A component reads it
    /// to know whether layout is observed (`observesLayout`) before adding layout probes.
    @Entry public var openUIRenderObserver: (any OpenUIRenderObserver)? = nil
    /// The clipping containers around a view, outermost first (layout instrumentation).
    @Entry var openUILayoutClips: [OpenUINodeID] = []
}

/// Reports the frame of the view it is the background of (`.background { LayoutProbe(...) }`), only
/// while the observer observes layout: in production it is never created.
struct LayoutProbe: View {
    let node: OpenUINodeID
    let part: OpenUILayoutReport.Part
    @Environment(\.openUIRenderObserver) private var observer
    @Environment(\.openUILayoutClips) private var clips
    @State private var probe = LayoutProbe.next()

    private static var counter = 0
    private static func next() -> Int {
        counter += 1
        return counter
    }

    var body: some View {
        Color.clear
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .named(OpenUILayoutReport.coordinateSpace)) } action: { frame in
                observer?.didLayout(OpenUILayoutReport(node: node, part: part, frame: frame, clips: clips, probe: probe))
            }
            .onDisappear {
                observer?.didLayout(OpenUILayoutReport(node: node, part: part, frame: nil, clips: clips, probe: probe))
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

extension View {
    /// Reports this view's frame as `part` of `node` while `active` (layout instrumentation, for
    /// component libraries: pass `observer?.observesLayout == true`; inactive it adds nothing).
    public func openUILayoutProbe(_ active: Bool, _ node: OpenUINodeID, _ part: OpenUILayoutReport.Part) -> some View {
        background { if active { LayoutProbe(node: node, part: part) } }
    }

    /// Marks this view's content as clipped by `node`'s `.clip` box while `active` (layout
    /// instrumentation, for component libraries).
    public func openUILayoutClip(_ active: Bool, _ node: OpenUINodeID) -> some View {
        transformEnvironment(\.openUILayoutClips) { if active { $0.append(node) } }
    }
}


extension View {
    /// Attaches a render observer to the OpenUI views inside (nil: none).
    public func openUIRenderObserver(_ observer: (any OpenUIRenderObserver)?) -> some View {
        environment(\.openUIRenderObserver, observer)
    }
}

/// A stable identity of one component instance.
public struct OpenUINodeID: Hashable, Sendable, CustomStringConvertible {
    let raw: Int
    public var description: String { "#\(raw)" }

    /// No node (a default before a view is given its component's `context.nodeID`).
    public static let none = OpenUINodeID(raw: -1)
}

/// A read-only view of one node of the runtime tree, as it is now.
@MainActor
public struct OpenUINodeInfo {
    let node: Node

    init(_ node: Node) { self.node = node }

    /// What kind of view the node has.
    public enum Kind: Sendable, Equatable {
        /// A component with its own view.
        case view
        /// A sub-component its parent draws.
        case part
        /// A spec component with no registered view (drawn as nothing).
        case placeholder
    }

    /// One entry of a slot.
    public enum Entry {
        case scalar(OpenUIValue)
        case child(OpenUINodeInfo)
    }

    public var id: OpenUINodeID { OpenUINodeID(raw: node.id) }
    public var typeName: String { node.typeName }
    public var kind: Kind {
        switch node.kind {
        case .view: return .view
        case .part: return .part
        case .placeholder: return .placeholder
        }
    }

    /// The data props in schema order, `$bindings` resolved to their variable's value.
    public var props: [(name: String, value: OpenUIValue)] {
        zip(node.content.names, node.content.props).compactMap { name, prop in
            guard case .data(let v) = prop else { return nil }
            if case .binding(let b) = v.kind { return (name, node.sessionValue(b.target)) }
            return (name, v)
        }
    }

    /// The props holding components or arrays, in schema order: one entry list per top-level item.
    public var slots: [(name: String, items: [[Entry]])] {
        zip(node.content.names, node.content.props).compactMap { name, prop in
            guard case .slot(let items) = prop else { return nil }
            return (name, items.map { group in
                group.compactMap { entry -> Entry? in
                    switch entry {
                    case .scalar(let v): return .scalar(v)
                    case .child(let n): return .child(OpenUINodeInfo(n))
                    case .other: return nil
                    }
                }
            })
        }
    }
}

extension OpenUINodeInfo {
    /// Components held in plain-object props, by dotted path (`footer.button`), in schema order
    /// (`OpenUIComponentContext.entries(at:)`). They are not slots: the observed tree skips plain
    /// objects, but they are mounted and observed like any child when their parent draws them.
    public var objectSlots: [(path: String, entries: [Entry])] {
        node.content.objectSlots.map { slot in
            (slot.path, slot.entries.compactMap { entry -> Entry? in
                switch entry {
                case .scalar(let v): return .scalar(v)
                case .child(let n): return .child(OpenUINodeInfo(n))
                case .other: return nil
                }
            })
        }
    }
}

/// One render of a component view.
@MainActor
public struct OpenUIRenderedNode {
    public let info: OpenUINodeInfo
    /// The presses the view registered, in order (its own and its parts').
    public let presses: [OpenUIPress]
    /// The field it showed, for a form field.
    public let field: OpenUIFieldContext?
}
