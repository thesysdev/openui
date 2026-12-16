// One component instance in the runtime tree (the React fiber of one element). Long-lived: the tree
// reuses it while its position (prop, position path in that prop, type) stays, so SwiftUI keeps its view.
import Observation

/// What kind of view a node gets.
enum NodeKind: Equatable {
    /// A registered component with a view.
    case view
    /// A registered part: its parent draws it.
    case part
}

@MainActor
@Observable
final class Node {
    /// The only observed field. Assigned by the tree only when it differs.
    var content: NodeContent

    /// Unique for the life of the process (an observer's record key).
    @ObservationIgnored let id: Int
    /// The node's SwiftUI identity, derived from its position in the tree. The same program built
    /// again in a new tree (a widget's next snapshot) gets the same keys, so SwiftUI keeps its views
    /// and can animate what changed.
    @ObservationIgnored let key: Int
    @ObservationIgnored let typeName: String
    @ObservationIgnored let kind: NodeKind
    @ObservationIgnored let definition: OpenUIComponentDefinition?
    /// The latest evaluated element (read when the user acts: its action plan, its field name).
    @ObservationIgnored var element: OpenUIElement
    /// Children by position in this node's props.
    @ObservationIgnored var children: [ChildKey: Node] = [:]
    /// The form the node is drawn in (react-lang FormNameContext where its view is): the
    /// `openUIFormScope` environment value at its view, set each time the view draws; nil outside
    /// a form. Its presses and two-way props belong to it.
    @ObservationIgnored weak var drawnFormScope: FormScope?
    /// Slot entries charged in this node's subtree in the pass that built it, and the limit errors
    /// that pass reported there: replayed when the identity skip reuses the subtree.
    @ObservationIgnored var subtreeCount = 0
    @ObservationIgnored var subtreeSteps = 0
    @ObservationIgnored var subtreeLimitErrors: [OpenUIError] = []
    /// Every prop's value as evaluated in the latest pass, limits applied (what views read).
    @ObservationIgnored var values: [String: OpenUIValue] = [:]
    /// Set when the node leaves the tree (its views may still be on screen for a frame).
    @ObservationIgnored var detached = false
    /// The session's state, to resolve bindings for observers (untracked reads).
    @ObservationIgnored let state: StateStore

    init(id: Int, key: Int, typeName: String, kind: NodeKind, definition: OpenUIComponentDefinition?, element: OpenUIElement,
         content: NodeContent, state: StateStore) {
        self.id = id; self.key = key; self.typeName = typeName; self.kind = kind; self.definition = definition
        self.element = element; self.content = content; self.state = state
    }

    /// A state key's value, untracked.
    func sessionValue(_ key: String) -> OpenUIValue { state.get(key) ?? .null }

    /// Marks this node and its subtree as gone.
    func detach() {
        var stack: [Node] = [self]
        while let n = stack.popLast() {
            n.detached = true
            stack.append(contentsOf: n.children.values)
        }
    }

    /// The child made from `element` (by identity): its `occurrence`-th one when the element is
    /// listed more than once (`items = [a, a]` is two children, by position as react's keys), in
    /// prop and position order, preferring the children of the prop `prop`; nil when none.
    func child(of element: OpenUIElement, prop: String? = nil, occurrence: Int = 0) -> Node? {
        let all = children.filter { $0.value.element === element }
            .sorted { $0.key.precedes($1.key) }
        let inProp = prop.map { p in all.filter { ChildKey.root($0.key.prop) == p } } ?? []
        let matches = inProp.isEmpty ? all : inProp
        return matches.isEmpty ? nil : matches[min(occurrence, matches.count - 1)].value
    }

    /// A data prop's value as stored (limits applied); nil when absent or a slot.
    func data(_ prop: String) -> OpenUIValue? {
        guard let i = content.names.firstIndex(of: prop), case .data(let v) = content.props[i] else { return nil }
        return v
    }

    /// A prop's value as written, a slot's (an array literal) included; nil when absent.
    func written(_ prop: String) -> OpenUIValue? {
        guard has(prop) else { return nil }
        return values[prop]
    }

    /// A slot prop's entries, grouped by top-level item; nil when the prop is not a slot.
    func slot(_ prop: String) -> [[SlotEntry]]? {
        guard let i = content.names.firstIndex(of: prop), case .slot(let items) = content.props[i] else { return nil }
        return items
    }

    /// Whether the prop was passed (an explicit null included).
    func has(_ prop: String) -> Bool {
        guard let i = content.names.firstIndex(of: prop) else { return false }
        if case .absent = content.props[i] { return false }
        return true
    }
}

/// A child's place in its parent: the prop, its position path in that prop as written, and its type.
/// The path is react-lang's keys (`Fragment key={i}` per array item, null included, nested for a
/// nested array): an earlier item appearing, disappearing or growing never shifts a later one. A
/// slot that appears late in one prop never shifts the children of another.
struct ChildKey: Hashable {
    let prop: String
    let path: [Int]
    let type: String

    /// Prop, then position, order.
    func precedes(_ other: ChildKey) -> Bool {
        prop != other.prop ? prop < other.prop : path.lexicographicallyPrecedes(other.path)
    }

    /// The prop a path starts with (`footer` of `footer.button`, `value` of `value[3].label`).
    static func root(_ path: String) -> String {
        String(path.prefix { $0 != "." && $0 != "[" })
    }
}

/// What a node's view draws, per prop in schema order. Equal contents draw the same.
struct NodeContent: Equatable {
    /// Prop names in schema order (shared per type).
    let names: [String]
    var props: [PropContent]
    /// Components held in plain-object props, by dotted path (`footer.button`) in declaration
    /// order: the entries at each path whose declared type holds components, walked as a slot.
    var objectSlots: [ObjectSlot] = []

    func objectSlot(_ path: String) -> [SlotEntry]? { objectSlots.first { $0.path == path }?.entries }

    static func == (a: NodeContent, b: NodeContent) -> Bool { a.props == b.props && a.objectSlots == b.objectSlots }
}

/// The entries at one dotted path inside a plain-object prop.
struct ObjectSlot: Equatable {
    let path: String
    let entries: [SlotEntry]
}

enum PropContent: Equatable {
    /// Not passed (or `undefined`).
    case absent
    /// A value drawn as data: scalars, objects, actions, bindings (kept as bindings).
    case data(OpenUIValue)
    /// A component or an array: one list per top-level item (a nested array is walked in place).
    case slot([[SlotEntry]])
}

/// One entry of a slot, in tree order.
enum SlotEntry: Equatable {
    /// A string, number or boolean: drawn as text.
    case scalar(OpenUIValue)
    /// A component.
    case child(Node)
    /// Anything else (null, a plain object, an action): kept so a change redraws, never drawn.
    case other(OpenUIValue)

    static func == (a: SlotEntry, b: SlotEntry) -> Bool {
        switch (a, b) {
        case (.scalar(let x), .scalar(let y)), (.other(let x), .other(let y)): return x == y
        case (.child(let x), .child(let y)): return x === y
        default: return false
        }
    }
}
