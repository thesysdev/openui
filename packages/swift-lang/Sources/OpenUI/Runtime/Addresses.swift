extension ChildKey {
    func step(in parent: OpenUIElement) -> OpenUIElementAddress.Step {
        parent.addressStep(prop: prop, path: path, type: type)
    }

    init(_ step: OpenUIElementAddress.Step) {
        self.init(prop: step.prop, path: step.path, type: step.type)
    }
}

extension OpenUISession {
    /// Only the out-of-process delivery path needs to walk the tree.
    func address(of node: Node) -> OpenUIElementAddress? {
        guard let root else { return nil }
        func find(_ current: Node, at address: OpenUIElementAddress) -> OpenUIElementAddress? {
            if current === node { return address }
            for (key, child) in current.children {
                if let match = find(child, at: address.appending(key.step(in: current.element))) {
                    return match
                }
            }
            return nil
        }
        return find(root, at: .root)
    }

    func node(at address: OpenUIElementAddress) -> Node? {
        address.steps.reduce(root) { $0?.children[ChildKey($1)] }
    }
}
