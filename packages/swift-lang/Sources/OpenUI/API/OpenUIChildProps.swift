extension OpenUIChild {
    /// Read a label without linking the module that implements the child.
    public func stringProp(_ name: String) -> String? { node.element.props[name]?.stringValue }
}
