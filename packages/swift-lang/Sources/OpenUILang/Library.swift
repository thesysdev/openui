// lang-core library.ts (the library JSON reading part: createLibrary / toJSONSchema), functions.ts
// (defineFunction -> LibraryFunction) and reactive.ts (isReactiveSchema -> bindable metadata).

/// lang-core functions.ts `DefinedFunction.fn`: a host implementation of a library function. It
/// receives the validated args by parameter name and returns a value (host data, read as data).
public struct LibraryFunction: Sendable {
    let body: @Sendable (PropObject) throws -> PropValue
    public init(_ body: @escaping @Sendable (PropObject) throws -> PropValue) { self.body = body }
}

/// lang-core `createLibrary` + `createParser`/`createStreamingParser`: a library built once from its
/// JSON (`LibrarySpec`: `root`, `schema` with component `$defs`, `functions` and `actions`, and
/// `components` with signatures) plus host function implementations. Immutable and shareable across
/// documents and threads. It is the one function registry: lang-core's `EvaluationContext.functions`
/// and `.actions` are this library's.
public struct Library: Sendable {
    final class Storage: Sendable {
        let rootName: String?
        let schema: CompiledSchema
        let defs: PropObject
        let bindable: [String: Set<String>]
        let implementations: [String: LibraryFunction]
        init(rootName: String?, schema: CompiledSchema, defs: PropObject, bindable: [String: Set<String>], implementations: [String: LibraryFunction]) {
            self.rootName = rootName; self.schema = schema; self.defs = defs; self.bindable = bindable; self.implementations = implementations
        }
    }
    let storage: Storage

    /// Builds a library from its JSON. Throws `parse-failed` for malformed JSON and `depth-limit` for
    /// schemas nested deeper than the budget.
    public init(json: LangText, functions: [String: LibraryFunction] = [:]) throws(OpenUIError) {
        let spec = try PropValue(json: json)
        guard let o = spec.objectValue else {
            throw OpenUIError(source: .parser, code: .parseFailed, message: "The library JSON must be an object")
        }
        let schema = o.get("schema")?.objectValue ?? .empty
        let compiled = try compileSchema(schema)
        let defs = schema.get("$defs")?.objectValue ?? .empty
        var bindable: [String: Set<String>] = [:]
        if let components = o.get("components")?.objectValue {
            for (name, component) in components.pairs {
                bindable[name] = Library.bindableProps(component.objectValue ?? .empty, defs.get(name)?.objectValue)
            }
        }
        storage = Storage(rootName: o.get("root")?.stringValue?.string, schema: compiled, defs: defs, bindable: bindable, implementations: functions)
    }

    /// The root component's name (lang-core `library.root`).
    public var rootName: String? { storage.rootName }
    /// The component names, in schema order.
    public var componentNames: [String] { storage.schema.componentOrder }
    /// A component's params; their order is the positional order.
    public func params(ofComponent name: String) -> [ParamDef] { storage.schema.components[name] ?? [] }
    /// A library action's params.
    public func params(ofAction name: String) -> [ParamDef] { storage.schema.actions[name]?.params ?? [] }
    /// lang-core reactive.ts isReactiveSchema: whether a `$state` passed to the prop is a two-way binding.
    public func isBindable(component: String, prop: String) -> Bool { storage.bindable[component]?.contains(prop) ?? false }

    /// lang-core `createParser(schema).parse`: one batch parse.
    public func parse(_ source: LangText) -> ParseResult { parseProgram(source.utf16, library: self, streaming: false, complete: true) }
    /// lang-core `createStreamingParser(schema)`: a new streaming session.
    public func stream() -> StreamParser { StreamParser(library: self) }

    var schema: CompiledSchema { storage.schema }

    /// Bindable props, from explicit metadata when present: the component's `bindable` list, else
    /// properties marked `"x-openui-binding": true`; libraries with neither (lang 1.2) fall back to
    /// `bindablePropsFromSignature`.
    static func bindableProps(_ component: PropObject, _ def: PropObject?) -> Set<String> {
        if let list = component.get("bindable")?.arrayValue {
            return Set(list.items.compactMap { $0.stringValue?.string })
        }
        if let properties = def?.get("properties")?.objectValue,
           properties.values.contains(where: { $0.objectValue?.has("x-openui-binding") == true }) {
            return Set(properties.pairs.filter { $0.1.objectValue?.get("x-openui-binding")?.truthy == true }.map { $0.0 })
        }
        return bindablePropsFromSignature(component.get("signature")?.stringValue?.string ?? "")
    }
}

/// The one documented fallback for 1.2 libraries, which carry no binding metadata: props written
/// `name: $binding<...>` (or `name?: $binding<...>`) in the component's prompt signature, as lang-core's
/// fixture library marks them (`/(\w+)\??: \$binding</g`).
func bindablePropsFromSignature(_ signature: String) -> Set<String> {
    let u = Array(signature.utf16), marker = Array(": $binding<".utf16)
    var out = Set<String>()
    var i = 0
    while i + marker.count <= u.count {
        var colon = i
        if u[i] == 63 && i + 1 + marker.count <= u.count && u[(i + 1)..<(i + 1 + marker.count)].elementsEqual(marker) { colon = i + 1 }
        else if !u[i..<(i + marker.count)].elementsEqual(marker) { i += 1; continue }
        var start = i
        while start > 0 && isWordUnit(u[start - 1]) { start -= 1 }
        if start < i { out.insert(stringOf(u[start..<i])) }
        i = colon + marker.count
    }
    return out
}
