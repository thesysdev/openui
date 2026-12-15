extension OpenUIFunctionDefinition {
    public var libraryFunction: OpenUILibraryFunction { implementation }
}

extension OpenUILibrary {
    /// The same pure function implementations for a host evaluating a program without views.
    public var functionImplementations: [String: OpenUILibraryFunction] {
        Dictionary(uniqueKeysWithValues: storage.typedFunctions.map { ($0.name, $0.libraryFunction) })
    }
}
