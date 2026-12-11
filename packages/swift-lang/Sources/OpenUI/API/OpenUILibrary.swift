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
    init(components: [OpenUIComponentDefinition], root: String,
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
    /// library plus `components`, functions, actions, tools and component groups (after the
    /// library's own, as given).
    func adding(_ components: [OpenUIComponentDefinition], functions: [OpenUIFunctionDefinition] = [],
                actions: [OpenUIActionDefinition] = [], tools: [OpenUIToolDefinition] = [],
                groups: [OpenUIComponentGroup] = []) throws(OpenUILibraryError) -> OpenUILibrary {
        let all = storage.registered + components
        return OpenUILibrary(storage: try Self.build(all, root: storage.root,
                                                     groups: storage.groups + groups,
                                                     typedFunctions: storage.typedFunctions + functions,
                                                     actions: storage.actions + actions, tools: storage.tools + tools))
    }

    init(storage: Storage) { self.storage = storage }

    /// Every component name the model may use, in spec order.
    public var componentNames: [String] { storage.names }

    /// What the library knows about the component `name`, or nil (react-lang `library.components[name]`).
    public func component(named name: String) -> OpenUIComponentInfo? {
        guard let definition = storage.components[name] else { return nil }
        return OpenUIComponentInfo(name: definition.name, props: storage.propNames[name] ?? [])
    }

    /// react-lang `toSpec()`: the LibrarySpec JSON to send to the server that prompts the model.
    public var specJSON: String { storage.spec.jsonString }

    private static func build(_ components: [OpenUIComponentDefinition], root: String, groups: [OpenUIComponentGroup],
                              typedFunctions: [OpenUIFunctionDefinition], actions: [OpenUIActionDefinition],
                              tools: [OpenUIToolDefinition]) throws(OpenUILibraryError) -> Storage {
        // lang-core createLibrary: the root is one of the components (any component, a model too:
        // react-lang accepts a root whose renderer draws nothing).
        guard components.contains(where: { $0.name == root }) else {
            let available = components.map(\.name).joined(separator: ", ")
            throw OpenUILibraryError("Root component \"\(root)\" was not found in components. Available components: \(available)")
        }
        // lang-core createLibrary's `claim`: a function or action name is not a built-in, a reserved
        // call, a component or another function or action.
        var claimed = Set(components.map(\.name))
        for (kind, name) in typedFunctions.map({ ("Function", $0.name) }) + actions.map({ ("Action", $0.name) }) {
            guard !langIsReservedCall(name), claimed.insert(name).inserted else {
                throw OpenUILibraryError("\(kind) \"\(name)\" collides with a built-in, component, function, or action of the same name. Rename it.")
            }
        }
        // Tools, actions and functions take and return data only (a component or an action would never decode).
        func checkData(_ kind: String, _ what: String, _ name: String, _ params: [OpenUIProp], _ returns: OpenUIPropType?) throws(OpenUILibraryError) {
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
            try checkData("Tool", "a tool", tool.name, tool.params, tool.returns)
        }
        for action in actions { try checkData("Action", "an action", action.name, action.params, nil) }
        for function in typedFunctions { try checkData("Function", "a function", function.name, function.params, function.returns) }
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
                                                                                         params: $0.params, returns: $0.returns,
                                                                                         nullable: $0.returnsNullable) },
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
        return Storage(parser: parser, components: byName, names: parser.componentNames, spec: spec, root: root,
                       registered: components, groups: groups,
                       typedFunctions: typedFunctions, actions: actions, tools: tools)
    }
}

/// What a library knows about one component (`OpenUILibrary.component(named:)`).
public struct OpenUIComponentInfo: Sendable, Equatable {
    public let name: String
    /// The props in schema order (the order the model writes them).
    public let props: [String]
}

/// react-lang `componentGroups` as the spec writes them (`{name, components, notes?}`); apps write
/// `OpenUIGroup`.
struct OpenUIComponentGroup: Sendable {
    let name: String
    let components: [String]
    let notes: [String]

    init(name: String, components: [String], notes: [String] = []) {
        self.name = name; self.components = components; self.notes = notes
    }
}

/// A library construction failure, naming the component and prop.
public struct OpenUILibraryError: LocalizedError, CustomStringConvertible, Sendable {
    public var errorDescription: String? { description }
    public let description: String
    init(_ description: String) { self.description = description }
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
/// prompt build. Call it from a unit test: `try OpenUI.exportSpec(AppLibrary.library, to: url)`.
/// With `promptOptions`, the file also carries them, as `openui generate --spec` writes them: the
/// backend reads `const { promptOptions, ...library } = spec`.
public func exportSpec(_ library: OpenUILibrary, promptOptions: OpenUIPromptOptions? = nil, to url: URL) throws {
    try Data(specFile(library, promptOptions).utf8).write(to: url, options: .atomic)
}

/// The spec file's text: the library's spec, then `promptOptions` when given, and a newline.
func specFile(_ library: OpenUILibrary, _ promptOptions: OpenUIPromptOptions?) -> String {
    guard let promptOptions, case .object(let spec) = library.storage.spec.kind else { return library.specJSON + "\n" }
    return OpenUIValue.record(spec.entries.map { ($0.key, $0.value) } + [("promptOptions", promptOptions.value)])
        .jsonString + "\n"
}

/// Keeps a committed spec file in step with `library`, like a snapshot test. Call it from a unit
/// test: `try OpenUI.checkSpec(AppLibrary.library)`, or with the prompt options the backend should
/// use: `try OpenUI.checkSpec(AppLibrary.library, promptOptions: AppLibrary.promptOptions)`.
///
/// - The file is `openui-spec.json` next to the calling test file, or `url`.
/// - No file yet: writes it. The same spec: passes.
/// - A different spec: throws ``OpenUISpecChanged``, so a component changed without its spec
///   fails the test (and CI). Run the test with `OPENUI_UPDATE_SPEC=1` to write the new spec
///   (`TEST_RUNNER_OPENUI_UPDATE_SPEC=1` with `xcodebuild test`), then commit it.
public func checkSpec(
    _ library: OpenUILibrary, promptOptions: OpenUIPromptOptions? = nil, at url: URL? = nil,
    filePath: String = #filePath
) throws {
    let url = url ?? URL(fileURLWithPath: filePath).deletingLastPathComponent()
        .appendingPathComponent("openui-spec.json")
    let update = ProcessInfo.processInfo.environment["OPENUI_UPDATE_SPEC"].map { !["", "0", "false"].contains($0) } ?? false
    try checkSpec(specFile(library, promptOptions), at: url, update: update)
}

func checkSpec(_ spec: String, at url: URL, update: Bool) throws {
    guard !update, let committed = try? String(contentsOf: url, encoding: .utf8) else {
        return try Data(spec.utf8).write(to: url, options: .atomic)
    }
    if committed != spec { throw OpenUISpecChanged(path: url.path) }
}

/// ``checkSpec(_:at:filePath:)`` found a committed spec that differs from the library's.
public struct OpenUISpecChanged: Error, CustomStringConvertible, LocalizedError {
    /// The spec file.
    public let path: String

    public var description: String {
        "The OpenUI library changed: \(path) no longer matches it. Run the test again with "
            + "OPENUI_UPDATE_SPEC=1 (TEST_RUNNER_OPENUI_UPDATE_SPEC=1 with xcodebuild test) to update the "
            + "file, then commit it so the backend's prompt matches the app."
    }

    public var errorDescription: String? { description }
}
