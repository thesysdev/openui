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
            guard let value = element.props[name], !value.isAbsent else {
                props.append(.absent)
                continue
            }
            let declared = node.definition?.props.first { $0.name == name }
            let drawn = declared.map { Self.drawsScalars($0.type) } ?? true
            values[name] = value
            switch value.kind {
            case .element, .array:
                var items: [[SlotEntry]] = []
                // A single component has the empty path, an array item its index (react-lang keys).
                let tops = value.arrayValue.map { Array($0.enumerated()) } ?? [(-1, value)]
                for (i, top) in tops {
                    if !pass.hasRoom(component: node.typeName) { break }
                    var entries: [SlotEntry] = []
                    walk(top, into: &entries, parent: node, prop: name, path: i < 0 ? [] : [i], drawn: drawn,
                         depth: depth + 1, children: &children, pass: pass)
                    items.append(entries)
                }
                // A single component is one item; an array is one item per element.
                props.append(.slot(items))
                // The objects of an array of objects that hold components (a union case in a field).
                if let declared, case .array(let item) = declared.type.unnamed, case .object(let fields) = item.unnamed,
                   item.holdsComponents, let list = value.arrayValue {
                    for (i, element) in list.enumerated() {
                        if !pass.hasRoom(component: node.typeName) { break }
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
            } else if let declared {
                // An `any` part inside a typed prop (an inline object's `child: OpenUIEntry` in
                // `tabs: [{title, child}]`): follow the declared type to it, as an `any` prop above.
                typedAnyChildren(value, type: declared.type, path: name, inObject: false, parent: node, depth: depth + 1,
                                 children: &children, pass: pass)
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
            if !pass.hasRoom(component: parent.typeName) { return }
            guard let v = value[key: field.name], !v.isAbsent else { continue }
            let fieldPath = path + "." + field.name
            if case .object(let inner) = field.type.unnamed {
                if case .object = v.kind {
                    objectChildren(v, fields: inner, path: fieldPath, parent: parent, depth: depth + 1,
                                   children: &children, slots: &slots, pass: pass)
                }
                continue
            }
            var entries: [SlotEntry] = []
            walk(v, into: &entries, parent: parent, prop: fieldPath, path: [], drawn: true, depth: depth + 1,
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
            // A node already made this pass at this key (a typed field reached twice) is reused.
            children[key] = update(children[key] ?? parent.children[key], element, depth: depth + 1, pass: pass)
        case .array(let items):
            for (i, item) in items.items.enumerated() {
                if !pass.hasRoom(component: parent.typeName) || !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                anyChildren(item, path: "\(path)[\(i)]", inObject: inObject, parent: parent, depth: depth + 1,
                            children: &children, pass: pass)
            }
        case .object(let object):
            for (key, item) in object.entries {
                if !pass.hasRoom(component: parent.typeName) || !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                anyChildren(item, path: path + "." + key, inObject: true, parent: parent, depth: depth + 1,
                            children: &children, pass: pass)
            }
        default:
            return
        }
    }

    /// Components inside the `any` parts of a typed prop: the prop's value followed through its
    /// declared arrays, object fields, records and unions to each `any` part (an inline object's
    /// `child: OpenUIEntry` in `tabs: [{title, child}]`), walked as an `any` prop is above, with
    /// nodes keyed by path (`tabs[0].child`). A typed component field is not an `any` part: the
    /// slot and object walks already made its nodes. Every container followed is charged
    /// (`walkSteps`), as are the values of the `any` parts themselves (in `anyChildren`), so a
    /// shared value cannot multiply the walk.
    private func typedAnyChildren(_ value: OpenUIValue, type: OpenUIPropType, path: String, inObject: Bool, parent: Node,
                                  depth: Int, children: inout [ChildKey: Node], pass: LimitPass) {
        guard type.containsAny else { return }
        guard depth < OpenUILimits.nestingLimit else {
            pass.depthExceeded(component: parent.typeName, prop: path)
            return
        }
        switch type.unnamed {
        case .any:
            anyChildren(value, path: path, inObject: inObject, parent: parent, depth: depth, children: &children, pass: pass)
        case .array(let item):
            guard let items = value.arrayValue,
                  pass.step(component: parent.typeName, prop: ChildKey.root(path)) else { return }
            for (i, itemValue) in items.enumerated() {
                // Not in an object, an `any` item's elements are already the slot's nodes:
                // walking them again would only re-charge the same values.
                if !inObject, case .any = item.unnamed { continue }
                if !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                typedAnyChildren(itemValue, type: item, path: "\(path)[\(i)]", inObject: inObject, parent: parent,
                                 depth: depth + 1, children: &children, pass: pass)
            }
        case .object(let fields):
            guard case .object = value.kind,
                  pass.step(component: parent.typeName, prop: ChildKey.root(path)) else { return }
            for field in fields where field.type.containsAny {
                if !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                guard let fieldValue = value[key: field.name], !fieldValue.isAbsent else { continue }
                typedAnyChildren(fieldValue, type: field.type, path: path + "." + field.name, inObject: true,
                                 parent: parent, depth: depth + 1, children: &children, pass: pass)
            }
        case .record(let item):
            guard case .object(let object) = value.kind,
                  pass.step(component: parent.typeName, prop: ChildKey.root(path)) else { return }
            for (key, itemValue) in object.entries {
                if !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(path)) { return }
                typedAnyChildren(itemValue, type: item, path: path + "." + key, inObject: true, parent: parent,
                                 depth: depth + 1, children: &children, pass: pass)
            }
        case .union(let cases):
            // The first case that fits the value, as a union decodes it; a later `any` case
            // would only make the same nodes again.
            for fit in cases where fit.containsAny && Self.fits(value, fit) {
                typedAnyChildren(value, type: fit, path: path, inObject: inObject, parent: parent,
                                 depth: depth + 1, children: &children, pass: pass)
                break
            }
        default:
            return
        }
    }

    /// Whether a value can be of `type`, by kind (a union's first fitting case, as a union decodes
    /// it). An object fits only when every required field is there and fits: two object cases of a
    /// union (`{label, target}` and `{caption, media}`) are told apart by which fields the value
    /// holds, and a case whose required field is absent decodes to nothing. The check follows the
    /// declared fields only, never array items, so a shared value cannot multiply it.
    private static func fits(_ value: OpenUIValue, _ type: OpenUIPropType) -> Bool {
        switch type.unnamed {
        case .any:
            return true
        case .string, .choice:
            if case .string = value.kind { return true }
        case .number:
            if case .number = value.kind { return true }
        case .bool:
            if case .bool = value.kind { return true }
        case .literal(let literal):
            return value == literal
        case .component:
            if case .element = value.kind { return true }
        case .array:
            if case .array = value.kind { return true }
        case .object(let fields):
            guard case .object = value.kind else { return false }
            return fields.allSatisfy { field in
                guard field.isRequired else { return true }
                guard let fieldValue = value[key: field.name], !fieldValue.isAbsent, !fieldValue.isNull else { return false }
                return fits(fieldValue, field.type)
            }
        case .record:
            if case .object = value.kind { return true }
        case .action:
            if case .action = value.kind { return true }
        case .union(let cases):
            return cases.contains { fits(value, $0) }
        case .named:
            return false
        }
        return false
    }

    /// Rule 4: a component is a child, a scalar is text, a nested array is walked in place, anything
    /// else is kept but not drawn. `path` is the value's position in the prop (react-lang's keys).
    /// Every visited value is charged to `walkSteps`, so shared arrays cannot multiply the walk; the
    /// node cap counts what is drawn: components, and scalars when the prop is `drawn` as children
    /// (plain data a view reads itself does not use it up).
    private func walk(_ value: OpenUIValue, into entries: inout [SlotEntry], parent: Node, prop: String, path: [Int],
                      drawn: Bool, depth: Int, children: inout [ChildKey: Node], pass: LimitPass) {
        guard depth < OpenUILimits.nestingLimit else {
            pass.depthExceeded(component: parent.typeName, prop: prop)
            return
        }
        guard pass.step(component: parent.typeName, prop: ChildKey.root(prop)) else { return }
        switch value.kind {
        case .element(let element):
            guard pass.charge(component: parent.typeName) else { return }
            let key = ChildKey(prop: prop, path: path, type: element.typeName)
            let child = update(parent.children[key], element, depth: depth + 1, pass: pass)
            children[key] = child
            entries.append(.child(child))
        case .array(let items):
            for (i, item) in items.items.enumerated() {
                if drawn && !pass.hasRoom(component: parent.typeName) { return }
                if !pass.hasSteps(component: parent.typeName, prop: ChildKey.root(prop)) { return }
                walk(item, into: &entries, parent: parent, prop: prop, path: path + [i], drawn: drawn, depth: depth + 1,
                     children: &children, pass: pass)
            }
        case .string, .number, .bool:
            if drawn { guard pass.charge(component: parent.typeName) else { return } }
            entries.append(.scalar(value))
        case .null, .object, .action, .binding:
            entries.append(.other(value))
        }
    }

    /// Whether a prop's scalars are drawn as children: a prop that holds components, or a list of
    /// `any` (react-lang `renderNode(props.children)` of an `any[]`). Other data (a typed list, an
    /// `any` value) is read by the view itself.
    static func drawsScalars(_ type: OpenUIPropType) -> Bool {
        if type.holdsComponents { return true }
        if case .array(let item) = type.unnamed { return item.isAny || drawsScalars(item) }
        return false
    }

    private func makeNode(_ element: OpenUIElement) -> Node {
        Self.nextId += 1
        let definition = library.components[element.typeName]
        let kind: NodeKind = definition != nil && definition?.view == nil ? .part : .view
        return Node(id: Self.nextId, typeName: element.typeName, kind: kind, definition: definition, element: element,
                    content: NodeContent(names: [], props: []), state: state)
    }
}
