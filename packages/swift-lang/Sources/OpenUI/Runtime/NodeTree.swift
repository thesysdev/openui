// React's reconciliation, for evaluated element trees (react-lang Renderer's renderNode with
// `Fragment key={i}`; a slot holds the components of a prop, not plain objects). Each pass turns the evaluated
// root into long-lived nodes: a node is reused while its prop, position path in that prop and type stay; its
// content is assigned only when it differs, so SwiftUI reruns only the views that changed.

@MainActor
final class NodeTree {
    private(set) var root: Node?
    private let library: OpenUILibrary.Storage
    private let state: StateStore
    /// Node ids are unique across sessions (observers key records by them).
    private static var nextId = 0

    init(library: OpenUILibrary.Storage, state: StateStore) { self.library = library; self.state = state }

    /// Updates the tree from a new evaluated root and returns its root node.
    func reconcile(_ element: OpenUIElement?, pass: LimitPass) -> Node? {
        guard let element else {
            root?.detach()
            root = nil
            return nil
        }
        let reused = root.flatMap { $0.typeName == element.typeName ? $0 : nil }
        if let old = root, old !== reused { old.detach() }
        let next = update(reused, element, depth: 0, pass: pass)
        root = next
        return next
    }

    /// Clears the tree (a replaced message starts afresh only where its elements differ, so this is
    /// used only when the message has no root).
    func clear() {
        root?.detach()
        root = nil
    }

    private func update(_ existing: Node?, _ element: OpenUIElement, depth: Int, pass: LimitPass) -> Node {
        // Identity skip (lang-core returns a static element as the same instance): the subtree is
        // unchanged, so reuse it and replay what it charged, unless that would pass the node cap.
        if let node = existing, node.element === element,
           pass.entries + node.subtreeCount <= OpenUILimits.nodes,
           pass.steps + node.subtreeSteps <= OpenUILimits.walkSteps {
            pass.entries += node.subtreeCount
            pass.steps += node.subtreeSteps
            pass.replay(node.subtreeLimitErrors)
            return node
        }
        let node = existing ?? makeNode(element)
        node.element = element
        let startEntries = pass.entries, startSteps = pass.steps, startErrors = pass.errors.count
        var children: [ChildKey: Node] = [:]
        let names = library.propNames[node.typeName] ?? []
        var props: [PropContent] = []
        var values: [String: OpenUIValue] = [:]
        var objectSlots: [ObjectSlot] = []
        props.reserveCapacity(names.count)
        for name in names {
            guard let raw = element.props[name], !raw.isAbsent else {
                props.append(.absent)
                continue
            }
            let declared = node.definition?.props.first { $0.name == name }
            let value = raw
            values[name] = value
            switch value.kind {
            case .element, .array:
                var items: [[SlotEntry]] = []
                // A single component has the empty path, an array item its index (react-lang keys).
                let tops = value.arrayValue.map { Array($0.enumerated()) } ?? [(-1, value)]
                for (i, top) in tops {
                    if pass.exhausted { break }
                    var entries: [SlotEntry] = []
                    walk(top, into: &entries, parent: node, prop: name, path: i < 0 ? [] : [i], depth: depth + 1,
                         children: &children, pass: pass)
                    items.append(entries)
                }
                // A single component is one item; an array is one item per element.
                props.append(.slot(items))
                // The objects of an array of objects that hold components (a union case in a field).
                if let declared, case .array(let item) = declared.type.unnamed, case .object(let fields) = item.unnamed,
                   item.holdsComponents, let list = value.arrayValue {
                    for (i, element) in list.enumerated() where !pass.exhausted {
                        guard case .object = element.kind else { continue }
                        objectChildren(element, fields: fields, path: "\(name)[\(i)]", parent: node, depth: depth + 1,
                                       children: &children, slots: &objectSlots, pass: pass)
                    }
                }
            default:
                props.append(.data(value))
                if let declared, case .object(let fields) = declared.type.unnamed, case .object = value.kind {
                    objectChildren(value, fields: fields, path: name, parent: node, depth: depth + 1,
                                   children: &children, slots: &objectSlots, pass: pass)
                }
            }
            if declared?.type.isAny == true {
                anyChildren(value, path: name, inObject: false, parent: node, depth: depth + 1, children: &children, pass: pass)
            }
        }
        for (key, old) in node.children where children[key] !== old { old.detach() }
        node.children = children
        node.values = values
        node.subtreeCount = pass.entries - startEntries
        node.subtreeSteps = pass.steps - startSteps
        node.subtreeLimitErrors = Array(pass.errors[startErrors...])
        let content = NodeContent(names: names, props: props, objectSlots: objectSlots)
        if node.content != content { node.content = content }
        return node
    }

    /// Components inside a plain-object prop (react-ui CompositeCardItem `footer: {price, button}`):
    /// each field whose declared type holds components is walked as a slot under its dotted path,
    /// so those components are nodes like any child (mounted, observed, reused by position).
    private func objectChildren(_ value: OpenUIValue, fields: [OpenUIProp], path: String, parent: Node, depth: Int,
                                children: inout [ChildKey: Node], slots: inout [ObjectSlot], pass: LimitPass) {
        guard depth < OpenUILimits.nestingLimit else {
            pass.depthExceeded(component: parent.typeName, prop: path)
            return
        }
        for field in fields where field.type.holdsComponents {
            guard !pass.exhausted, let v = value[key: field.name], !v.isAbsent else { continue }
            let fieldPath = path + "." + field.name
            if case .object(let inner) = field.type {
                if case .object = v.kind {
                    objectChildren(v, fields: inner, path: fieldPath, parent: parent, depth: depth + 1,
                                   children: &children, slots: &slots, pass: pass)
                }
                continue
            }
            var entries: [SlotEntry] = []
            walk(v, into: &entries, parent: parent, prop: fieldPath, path: [], depth: depth + 1,
                 children: &children, pass: pass)
            slots.append(ObjectSlot(path: fieldPath, entries: entries))
        }
    }

    /// Components inside the objects of an `any` prop (`OpenUIValue`): children keyed by their path
    /// (`value[3].label`), so `OpenUIRender(value[3][key: "label"])` draws a node like any child
    /// (react-lang renderNode draws any element it is given). The slot walk already made the
    /// components reached through arrays alone; these are not drawn unless a view draws them. Every
    /// visited value is charged (`walkSteps`): a shared value is walked once per place it is used.
    private func anyChildren(_ value: OpenUIValue, path: String, inObject: Bool, parent: Node, depth: Int,
                             children: inout [ChildKey: Node], pass: LimitPass) {
        guard depth < OpenUILimits.nestingLimit else {
            pass.depthExceeded(component: parent.typeName, prop: path)
            return
        }
        guard pass.step(component: parent.typeName, prop: ChildKey.root(path)) else { return }
        switch value.kind {
        case .element(let element):
            guard inObject, pass.charge(component: parent.typeName) else { return }
            let key = ChildKey(prop: path, path: [], type: element.typeName)
            children[key] = update(parent.children[key], element, depth: depth + 1, pass: pass)
        case .array(let items):
            for (i, item) in items.items.enumerated() {
                if pass.exhausted || !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                anyChildren(item, path: "\(path)[\(i)]", inObject: inObject, parent: parent, depth: depth + 1,
                            children: &children, pass: pass)
            }
        case .object(let object):
            for (key, item) in object.entries {
                if pass.exhausted || !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                anyChildren(item, path: path + "." + key, inObject: true, parent: parent, depth: depth + 1,
                            children: &children, pass: pass)
            }
        default:
            return
        }
    }

    /// Rule 4: a component is a child, a scalar is text, a nested array is walked in place, anything
    /// else is kept but not drawn. `path` is the value's position in the prop (react-lang's keys).
    private func walk(_ value: OpenUIValue, into entries: inout [SlotEntry], parent: Node, prop: String, path: [Int],
                      depth: Int, children: inout [ChildKey: Node], pass: LimitPass) {
        guard depth < OpenUILimits.nestingLimit else {
            pass.depthExceeded(component: parent.typeName, prop: prop)
            return
        }
        // Every entry (arrays and data included) is charged, so shared arrays cannot multiply the walk.
        guard pass.charge(component: parent.typeName) else { return }
        switch value.kind {
        case .element(let element):
            let key = ChildKey(prop: prop, path: path, type: element.typeName)
            let child = update(parent.children[key], element, depth: depth + 1, pass: pass)
            children[key] = child
            entries.append(.child(child))
        case .array(let items):
            for (i, item) in items.items.enumerated() {
                if pass.exhausted { return }
                walk(item, into: &entries, parent: parent, prop: prop, path: path + [i], depth: depth + 1,
                     children: &children, pass: pass)
            }
        case .string, .number, .bool:
            entries.append(.scalar(value))
        case .null, .object, .action, .binding:
            entries.append(.other(value))
        }
    }

    private func makeNode(_ element: OpenUIElement) -> Node {
        Self.nextId += 1
        let definition = library.components[element.typeName]
        let kind: NodeKind = definition != nil && definition?.view == nil ? .part : .view
        return Node(id: Self.nextId, typeName: element.typeName, kind: kind, definition: definition, element: element,
                    content: NodeContent(names: [], props: []), state: state)
    }
}
