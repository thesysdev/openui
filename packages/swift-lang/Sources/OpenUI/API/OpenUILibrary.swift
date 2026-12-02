// react-lang library.ts `createLibrary({components, root})`, `library.extend(...)` and `toSpec()`.
// A library is built once and shared by every message: the parser's compiled schema and the
// component registry live here, never per message.

import Foundation

/// The components a model may use, their views, and the LibrarySpec JSON generated from them.
public struct OpenUILibrary: Sendable {
    /// What a session needs: the parser library, the registry and the per-type prop order.
    final class Storage: Sendable {
        let parser: LangLibrary
        let components: [String: OpenUIComponentDefinition]
        let names: [String]
        let spec: OpenUIValue
        let root: String
        let registered: [OpenUIComponentDefinition]
        let groups: [OpenUIComponentGroup]
        /// Library functions and actions declared with `@OpenUIFunction` and `@OpenUIAction`.
        let typedFunctions: [OpenUIFunctionDefinition]
        let actions: [OpenUIActionDefinition]
        /// Tools declared with `@OpenUITool` (exported in the spec's `tools`).
        let tools: [OpenUIToolDefinition]
        /// Prop names per component, in the spec's positional order.
        let propNames: [String: [String]]

        init(parser: LangLibrary, components: [String: OpenUIComponentDefinition], names: [String],
             spec: OpenUIValue, root: String, registered: [OpenUIComponentDefinition], groups: [OpenUIComponentGroup],
             typedFunctions: [OpenUIFunctionDefinition], actions: [OpenUIActionDefinition], tools: [OpenUIToolDefinition]) {
            self.parser = parser; self.components = components; self.names = names
            self.spec = spec; self.root = root; self.registered = registered; self.groups = groups
            self.typedFunctions = typedFunctions; self.actions = actions; self.tools = tools
            var order: [String: [String]] = [:]
            for name in names { order[name] = parser.params(ofComponent: name).map(\.name) }
            propNames = order
        }
    }
    let storage: Storage

    /// A library from component definitions (react-lang `createLibrary({components, root, componentGroups})`).
    @_spi(OpenUIBuilder) public init(components: [OpenUIComponentDefinition], root: String,
                componentGroups: [OpenUIComponentGroup] = []) throws(OpenUILibraryError) {
        storage = try Self.build(components, root: root, groups: componentGroups, typedFunctions: [], actions: [], tools: [])
    }

    /// A library with typed library functions, actions and tools (`@OpenUIFunction`,
    /// `@OpenUIAction`, `@OpenUITool`).
    init(components: [OpenUIComponentDefinition], root: String, typedFunctions: [OpenUIFunctionDefinition],
         actions: [OpenUIActionDefinition], tools: [OpenUIToolDefinition],
         componentGroups: [OpenUIComponentGroup]) throws(OpenUILibraryError) {
        storage = try Self.build(components, root: root, groups: componentGroups,
                                 typedFunctions: typedFunctions, actions: actions, tools: tools)
    }

    /// react-lang `library.extend({components: {add}, functions: {add}, actions: {add}})`: this
    /// library plus `components` (a component with a name already present replaces it), functions,
    /// actions, tools and component groups (`OpenUIComponentGroup.merging`). The builder form of
    /// `extend` (`extend(definitions:)`); the typed `extend` rejects a name already present first.
    func adding(_ components: [OpenUIComponentDefinition], functions: [OpenUIFunctionDefinition] = [],
                actions: [OpenUIActionDefinition] = [], tools: [OpenUIToolDefinition] = [],
                groups: [OpenUIComponentGroup] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        let replaced = Set(components.map(\.name))
        let all = storage.registered.filter { !replaced.contains($0.name) } + components
        return OpenUILibrary(storage: try Self.build(all, root: storage.root,
                                                     groups: OpenUIComponentGroup.merging(storage.groups + groups),
                                                     typedFunctions: storage.typedFunctions + functions,
                                                     actions: storage.actions + actions, tools: storage.tools + tools))
    }

    init(storage: Storage) { self.storage = storage }

    /// Every component name the model may use, in spec order.
    public var componentNames: [String] { storage.names }

    /// What the library knows about one component.
    public func component(named name: String) -> OpenUIComponentInfo? {
        guard let props = storage.propNames[name] else { return nil }
        let c = storage.components[name]
        return OpenUIComponentInfo(name: name, props: props, role: c?.role, hasView: c?.view != nil)
    }

    /// react-lang `toSpec()`: the LibrarySpec JSON to send to the server that prompts the model.
    public var specJSON: String { storage.spec.jsonString }

    private static func build(_ components: [OpenUIComponentDefinition], root: String, groups: [OpenUIComponentGroup],
                              typedFunctions: [OpenUIFunctionDefinition], actions: [OpenUIActionDefinition],
                              tools: [OpenUIToolDefinition]) throws(OpenUILibraryError) -> Storage {
        // lang-core createLibrary's `claim`: a function or action name is not a built-in, a reserved
        // call, a component or another function or action.
        var claimed = Set(components.map(\.name))
        for (kind, name) in typedFunctions.map({ ("Function", $0.name) }) + actions.map({ ("Action", $0.name) }) {
            guard !openUIReservedCallNames.contains(name), claimed.insert(name).inserted else {
                throw OpenUILibraryError("\(kind) \"\(name)\" collides with a built-in, component, function, or action of the same name. Rename it.")
            }
        }
        // Tools, actions and functions take and return data only (a component or an action would never decode).
        func checkData(_ kind: String, _ name: String, _ params: [OpenUIProp], _ returns: OpenUIPropType?) throws(OpenUILibraryError) {
            let what = "\(kind.prefix(1).lowercased() == "a" ? "an" : "a") \(kind.lowercased())"
            let rule = "(no components, models or actions; data structs are @OpenUIModel(.inline))"
            for p in params where !p.type.isData {
                throw OpenUILibraryError("\(kind) \"\(name)\": param \"\(p.name)\" is \(LibrarySpec.typeText(p.type)); \(what) takes data only \(rule)")
            }
            if let returns, !returns.isData {
                throw OpenUILibraryError("\(kind) \"\(name)\": its result is \(LibrarySpec.typeText(returns)); \(what) returns data only \(rule)")
            }
        }
        var toolNames = Set<String>()
        for tool in tools {
            guard toolNames.insert(tool.name).inserted else { throw OpenUILibraryError("Tool \"\(tool.name)\" is registered twice") }
            try checkData("Tool", tool.name, tool.params, tool.returns)
        }
        for action in actions { try checkData("Action", action.name, action.params, nil) }
        for function in typedFunctions { try checkData("Function", function.name, function.params, function.returns) }
        var byName: [String: OpenUIComponentDefinition] = [:]
        for c in components {
            guard byName[c.name] == nil else { throw OpenUILibraryError("Component \"\(c.name)\" is registered twice") }
            byName[c.name] = c
        }
        // `@OpenUIName` types: one type per name, and no component of that name (they share `$defs`).
        var namedTypes: [String: String] = [:]
        for c in components {
            for (name, schema) in LibrarySpec.namedTypes(c.props.map(\.type)) {
                if byName[name] != nil {
                    throw OpenUILibraryError("Type name \"\(name)\" (@OpenUIName) is also a component's name; give one of them another name")
                }
                if let other = namedTypes[name], other != schema {
                    throw OpenUILibraryError("Two different types are named \"\(name)\" (@OpenUIName); give one of them another name")
                }
                namedTypes[name] = schema
            }
        }
        let missing = LibrarySpec.references(components).filter { byName[$0] == nil }
        if let first = missing.first {
            let user = components.first { c in LibrarySpec.references([c]).contains(first) }?.name ?? "?"
            throw OpenUILibraryError("Component \"\(user)\" refers to \"\(first)\", which is not registered")
        }
        // lang-core validateChatLibrary: a group names components of the library only.
        for group in groups {
            for name in group.components where byName[name] == nil {
                throw OpenUILibraryError("Component group \"\(group.name)\" references unknown component \"\(name)\".")
            }
        }
        let spec = LibrarySpec.spec(components, root: root, groups: groups,
                                    functions: typedFunctions.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                                         params: $0.params, returns: $0.returns) },
                                    actions: actions.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                                params: $0.params, returns: nil) },
                                    tools: tools.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                            params: $0.params, returns: $0.returns) })
        var implementations: [String: OpenUIFunctionImplementation] = [:]
        for f in typedFunctions { implementations[f.name] = f.implementation }
        let parser: LangLibrary
        do { parser = try LibrarySpec.parserLibrary(spec, functions: implementations) } catch {
            throw OpenUILibraryError("The library spec could not be compiled: \(error.message)")
        }
        guard byName[root]?.view != nil else {
            throw OpenUILibraryError("The root component \"\(root)\" must be registered with a view")
        }
        return Storage(parser: parser, components: byName, names: parser.componentNames, spec: spec, root: root,
                       registered: components, groups: groups,
                       typedFunctions: typedFunctions, actions: actions, tools: tools)
    }
}

/// react-lang `componentGroups`: components the prompt lists together under a heading, with
/// notes for the model (usage patterns). Part of the spec (`{name, components, notes?}`); the
/// prompt generator reads them. A group naming a component the library does not have stops the
/// library's construction. Typed components take `OpenUIGroup`.
public struct OpenUIComponentGroup: Sendable {
    public let name: String
    public let components: [String]
    public let notes: [String]

    public init(name: String, components: [String], notes: [String] = []) {
        self.name = name; self.components = components; self.notes = notes
    }

    /// One group per name, in the order the names first appear; a later group with a name already
    /// present adds its components and notes to that group (how `extend` adds to a library's
    /// "Forms").
    static func merging(_ groups: [OpenUIComponentGroup]) -> [OpenUIComponentGroup] {
        var out: [OpenUIComponentGroup] = []
        for g in groups {
            if let i = out.firstIndex(where: { $0.name == g.name }) {
                out[i] = OpenUIComponentGroup(name: g.name, components: out[i].components + g.components, notes: out[i].notes + g.notes)
            } else {
                out.append(g)
            }
        }
        return out
    }
}

/// A library construction failure, naming the component and prop.
public struct OpenUILibraryError: LocalizedError, CustomStringConvertible, Sendable {
    public var errorDescription: String? { description }
    public let description: String
    init(_ description: String) { self.description = description }
}

/// One component as the library sees it.
public struct OpenUIComponentInfo: Sendable {
    public let name: String
    /// Prop names in positional (schema) order.
    public let props: [String]
    @_spi(OpenUIBuilder) public let role: OpenUIComponentRole?
    public let hasView: Bool
}

extension OpenUIPropType {
    /// Data only: no component or action anywhere inside (what a tool, an action or a function
    /// takes and returns).
    var isData: Bool {
        switch self {
        case .component, .action: return false
        case .string, .number, .bool, .any, .choice, .literal: return true
        case .array(let item), .record(let item): return item.isData
        case .union(let types): return types.allSatisfy(\.isData)
        case .object(let fields): return fields.allSatisfy { $0.type.isData }
        case .named(_, let inner): return inner.isData
        }
    }
}

/// Writes `library`'s spec (`specJSON`, plus a newline) to a file: the input of the backend's
/// prompt build (README "Export the spec"). What `swift package openui-export-spec` runs; call it
/// from a unit test or a build step in an Xcode project: `try OpenUI.exportSpec(AppLibrary.library, to: url)`.
public func exportSpec(_ library: OpenUILibrary, to url: URL) throws {
    try Data((library.specJSON + "\n").utf8).write(to: url, options: .atomic)
}
