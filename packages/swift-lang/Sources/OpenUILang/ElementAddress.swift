/// One lookup inside the data of a component prop. Object keys are literal, including dots.
public enum ValuePathStep: Hashable, Sendable, Codable {
    case key(String)
    case index(Int)
}

/// A route from the root through the renderer's child keys.
public struct ElementAddress: Hashable, Sendable, Codable {
    public struct Step: Hashable, Sendable, Codable {
        public let prop: String
        public let path: [Int]
        public let type: String
        private let positional: Bool?

        /// A manually built address conservatively treats array positions as movable.
        public var isPositional: Bool { positional ?? !path.isEmpty }

        public init(prop: String, path: [Int], type: String, isPositional: Bool? = nil) {
            self.prop = prop
            self.path = path
            self.type = type
            positional = isPositional == !path.isEmpty ? nil : isPositional
        }
    }

    public let steps: [Step]
    public init(_ steps: [Step]) { self.steps = steps }
    public static let root = ElementAddress([])
    public func appending(_ step: Step) -> ElementAddress { ElementAddress(steps + [step]) }
    public var isPositional: Bool { steps.contains(where: \.isPositional) }
}

extension ElementNode {
    /// Attach the same position metadata to a renderer child key as the headless walk.
    public func addressStep(prop: String, path: [Int], type: String) -> ElementAddress.Step {
        let key = ElementAddress.Step(prop: prop, path: path, type: type)
        guard let child = child(matching: key) else { return key }
        return ElementAddress.Step(prop: prop, path: path, type: type, isPositional: child.step.isPositional)
    }

    public func element(at address: ElementAddress) -> ElementNode? {
        var node = self
        for step in address.steps {
            guard let child = node.child(matching: step) else { return nil }
            node = child.element
        }
        return node
    }

    private func child(matching key: ElementAddress.Step) -> (step: ElementAddress.Step, element: ElementNode)? {
        var match: (ElementAddress.Step, ElementNode)?
        walkProps { value, path, positional in
            guard case .element(let element) = value.kind, element.typeName == key.type else { return true }
            let step = childKey(path, element.typeName, positional)
            // In an 'any' object the renderer includes even trailing indices in the prop text.
            let bracketed = key.path.isEmpty && step.prop.contains(".")
                && key.prop == step.prop + step.path.map { "[\($0)]" }.joined()
            guard (key.prop == step.prop && key.path == step.path) || bracketed else { return true }
            match = (step, element)
            return false
        }
        return match
    }

    /// Root first. Shared subtrees are visited at each address. A tree over the walk budget
    /// returns no addresses, so a host validating the result never accepts a partial walk.
    public func addressedElements() -> [(address: ElementAddress, element: ElementNode)] {
        var result: [(ElementAddress, ElementNode)] = []
        let budget = EvaluationBudget()
        func visit(_ node: ElementNode, _ address: ElementAddress) -> Bool {
            result.append((address, node))
            return node.walkProps(budget: budget) { value, path, positional in
                guard case .element(let child) = value.kind else { return true }
                return visit(child, address.appending(childKey(path, child.typeName, positional)))
            }
        }
        return visit(self, .root) ? result : []
    }

    public func path(ofAction plan: ActionPlan) -> [ValuePathStep]? {
        var match: [ValuePathStep]?
        walkProps { value, path, _ in
            guard case .action(let action) = value.kind else { return true }
            if action.identity === plan.identity {
                match = path
                return false
            }
            if match == nil && action == plan { match = path }
            return true
        }
        return match
    }

    public func action(at path: [ValuePathStep]) -> ActionPlan? {
        var value = PropValue(.object(props))
        for step in path {
            switch (value.kind, step) {
            case (.object(let object), .key(let key)):
                guard let next = object[key] else { return nil }
                value = next
            case (.array(let array), .index(let i)) where array.items.indices.contains(i):
                value = array.items[i]
            default: return nil
            }
        }
        guard case .action(let plan) = value.kind else { return nil }
        return plan
    }

    /// Descend through data, stopping at each action or child (its props have a new owner).
    @discardableResult
    private func walkProps(budget: EvaluationBudget = EvaluationBudget(),
                           visit: (PropValue, [ValuePathStep], Bool) -> Bool) -> Bool {
        func walk(_ value: PropValue, _ path: [ValuePathStep], _ positional: Bool) -> Bool {
            guard budget.work(), path.count <= nestingLimit else { return false }
            switch value.kind {
            case .array(let array):
                for (i, item) in array.items.enumerated() {
                    if !walk(item, path + [.index(i)], positional || !array.fixedPositions) { return false }
                }
            case .object(let object):
                for (key, item) in object.pairs {
                    if !walk(item, path + [.key(key)], positional) { return false }
                }
            case .element, .action: return visit(value, path, positional)
            default: break
            }
            return true
        }
        return walk(PropValue(.object(props)), [], false)
    }
}

/// Object fields use dotted paths, including any preceding array indices. Only the
/// trailing array indices belong to ChildKey.path.
private func childKey(_ path: [ValuePathStep], _ type: String, _ positional: Bool) -> ElementAddress.Step {
    var prop = ""
    var indices: [Int] = []
    for step in path {
        switch step {
        case .key(let key):
            for i in indices { prop += "[\(i)]" }
            indices.removeAll()
            if !prop.isEmpty { prop += "." }
            prop += key
        case .index(let index): indices.append(index)
        }
    }
    return .init(prop: prop, path: indices, type: type, isPositional: positional)
}
