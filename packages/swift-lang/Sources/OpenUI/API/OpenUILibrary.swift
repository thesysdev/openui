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
        /// Spec component names without a registered view (drawn as placeholders).
        let placeholders: Set<String>
        let names: [String]
        let spec: OpenUIValue
        let root: String
        let registered: [OpenUIComponentDefinition]
        let functions: [String: OpenUIFunctionImplementation]
        let baseSpec: String?
        let policy: UnsupportedPolicy
        let groups: [OpenUIComponentGroup]
        /// Library functions and actions declared with `@OpenUIFunction` and `@OpenUIAction`.
        let typedFunctions: [OpenUIFunctionDefinition]
        let actions: [OpenUIActionDefinition]
        /// Tools declared with `@OpenUITool` (exported in the spec's `tools`).
        let tools: [OpenUIToolDefinition]
        /// Prop names per component, in the spec's positional order.
        let propNames: [String: [String]]

        init(parser: LangLibrary, components: [String: OpenUIComponentDefinition], placeholders: Set<String>, names: [String],
             spec: OpenUIValue, root: String, registered: [OpenUIComponentDefinition], functions: [String: OpenUIFunctionImplementation],
             baseSpec: String?, policy: UnsupportedPolicy, groups: [OpenUIComponentGroup],
             typedFunctions: [OpenUIFunctionDefinition], actions: [OpenUIActionDefinition], tools: [OpenUIToolDefinition]) {
            self.parser = parser; self.components = components; self.placeholders = placeholders; self.names = names
            self.spec = spec; self.root = root; self.registered = registered; self.functions = functions
            self.baseSpec = baseSpec; self.policy = policy; self.groups = groups
            self.typedFunctions = typedFunctions; self.actions = actions; self.tools = tools
            var order: [String: [String]] = [:]
            for name in names { order[name] = parser.params(ofComponent: name).map(\.name) }
            propNames = order
        }
    }
    let storage: Storage

    /// What to do with a component the spec defines but no view is registered for.
    public enum UnsupportedPolicy: Sendable {
        /// Library construction fails.
        case fail
        /// Draw nothing (a zero-size placeholder); the observer reports it as `.placeholder`.
        case placeholder
    }

    /// A library from component definitions.
    /// - `root`: the component the model's `root = ...` statement must use.
    /// - `functions`: implementations of library functions the spec declares (`baseSpec`).
    /// - `baseSpec`: a LibrarySpec JSON the server uses (react-lang `toSpec()` output). Registered
    ///   components it defines must match its props; the others are added to it. Without it the
    ///   spec is generated from `components`.
    /// - `unsupported`: what to do with a spec component that has no registered view.
    /// - `componentGroups`: headings and notes the prompt lists components under (react-lang
    ///   `componentGroups`; generated spec only).
    @_spi(OpenUIBuilder) public init(components: [OpenUIComponentDefinition], root: String, functions: [String: OpenUIFunctionImplementation] = [:],
                baseSpec: String? = nil, unsupported: UnsupportedPolicy = .fail,
                componentGroups: [OpenUIComponentGroup] = []) throws(OpenUILibraryError) {
        storage = try Self.build(components, root: root, functions: functions, baseSpec: baseSpec, policy: unsupported,
                                 groups: componentGroups, typedFunctions: [], actions: [], tools: [])
    }

    /// A library with typed library functions, actions and tools (`@OpenUIFunction`,
    /// `@OpenUIAction`, `@OpenUITool`).
    init(components: [OpenUIComponentDefinition], root: String, typedFunctions: [OpenUIFunctionDefinition],
         actions: [OpenUIActionDefinition], tools: [OpenUIToolDefinition],
         componentGroups: [OpenUIComponentGroup]) throws(OpenUILibraryError) {
        storage = try Self.build(components, root: root, functions: [:], baseSpec: nil, policy: .fail, groups: componentGroups,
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
        return OpenUILibrary(storage: try Self.build(all, root: storage.root, functions: storage.functions,
                                                     baseSpec: storage.baseSpec, policy: storage.policy,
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

    private static func build(_ components: [OpenUIComponentDefinition], root: String, functions: [String: OpenUIFunctionImplementation],
                              baseSpec: String?, policy: UnsupportedPolicy, groups: [OpenUIComponentGroup],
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
        // Tools: one per name, data in and out (a component or an action cannot cross a tool call).
        var toolNames = Set<String>()
        for tool in tools {
            guard toolNames.insert(tool.name).inserted else { throw OpenUILibraryError("Tool \"\(tool.name)\" is registered twice") }
            for p in tool.params where !p.type.isData {
                throw OpenUILibraryError("Tool \"\(tool.name)\": param \"\(p.name)\" is \(LibrarySpec.typeText(p.type)); a tool takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
            }
            if let returns = tool.returns, !returns.isData {
                throw OpenUILibraryError("Tool \"\(tool.name)\": its result is \(LibrarySpec.typeText(returns)); a tool returns data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
            }
        }
        // Actions and functions: data in (and out); a component or an action in a param would never
        // decode (the model's value is a call or an element, not data).
        for action in actions {
            for p in action.params where !p.type.isData {
                throw OpenUILibraryError("Action \"\(action.name)\": param \"\(p.name)\" is \(LibrarySpec.typeText(p.type)); an action takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
            }
        }
        for function in typedFunctions {
            for p in function.params where !p.type.isData {
                throw OpenUILibraryError("Function \"\(function.name)\": param \"\(p.name)\" is \(LibrarySpec.typeText(p.type)); a function takes data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
            }
            if let returns = function.returns, !returns.isData {
                throw OpenUILibraryError("Function \"\(function.name)\": its result is \(LibrarySpec.typeText(returns)); a function returns data only (no components, models or actions; data structs are @OpenUIModel(.inline))")
            }
        }
        var byName: [String: OpenUIComponentDefinition] = [:]
        for c in components {
            guard byName[c.name] == nil else { throw OpenUILibraryError("Component \"\(c.name)\" is registered twice") }
            byName[c.name] = c
            if c.role != .part && c.view == nil { throw OpenUILibraryError("Component \"\(c.name)\" has a schema but no view") }
            if case .formField(let nameProp, let valueProp, let rulesProp) = c.role {
                for p in [nameProp] + [valueProp, rulesProp].compactMap({ $0 }) where !c.props.contains(where: { $0.name == p }) {
                    throw OpenUILibraryError("Component \"\(c.name)\": role names prop \"\(p)\", which it does not declare")
                }
            }
            if case .formScope(let nameProp) = c.role, !c.props.contains(where: { $0.name == nameProp }) {
                throw OpenUILibraryError("Component \"\(c.name)\": role names prop \"\(nameProp)\", which it does not declare")
            }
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
        let spec: OpenUIValue
        if let baseSpec {
            let base: OpenUIValue
            do { base = try LibrarySpec.parse(baseSpec) } catch {
                throw OpenUILibraryError("The base spec is not valid JSON: \(error.message)")
            }
            let defined = Set(LibrarySpec.componentNames(base))
            for c in components where defined.contains(c.name) {
                let specProps = LibrarySpec.propNames(base, c.name) ?? []
                for p in c.props where !specProps.contains(p.name) {
                    throw OpenUILibraryError("Component \"\(c.name)\": prop \"\(p.name)\" is not in the library spec (spec props: \(specProps.joined(separator: ", ")))")
                }
            }
            let resolved = LibrarySpec.resolvingSlots(components, known: defined.union(byName.keys))
            spec = LibrarySpec.merging(base, resolved.filter { !defined.contains($0.name) })
        } else {
            let missing = LibrarySpec.references(components).filter { byName[$0] == nil }
            if let first = missing.first, policy == .fail {
                let user = components.first { c in LibrarySpec.references([c]).contains(first) }?.name ?? "?"
                throw OpenUILibraryError("Component \"\(user)\" refers to \"\(first)\", which is not registered (register it, or pass unsupported: .placeholder)")
            }
            // No empty stubs: names nothing registers are dropped from the lists.
            let resolved = LibrarySpec.resolvingSlots(components, known: Set(byName.keys))
            let stubs = LibrarySpec.references(resolved).filter { byName[$0] == nil }
            // lang-core validateChatLibrary: a group names components of the library only.
            let known = Set(byName.keys).union(stubs)
            for group in groups {
                for name in group.components where !known.contains(name) {
                    throw OpenUILibraryError("Component group \"\(group.name)\" references unknown component \"\(name)\".")
                }
            }
            spec = LibrarySpec.spec(resolved, placeholders: stubs, root: root, groups: groups,
                                    functions: typedFunctions.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                                         params: $0.params, returns: $0.returns) },
                                    actions: actions.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                                params: $0.params, returns: nil) },
                                    tools: tools.map { LibrarySpec.CallSpec(name: $0.name, description: $0.description,
                                                                            params: $0.params, returns: $0.returns) })
        }
        var implementations = functions
        for f in typedFunctions { implementations[f.name] = f.implementation }
        let parser: LangLibrary
        do { parser = try LibrarySpec.parserLibrary(spec, functions: implementations) } catch {
            throw OpenUILibraryError("The library spec could not be compiled: \(error.message)")
        }
        let names = parser.componentNames
        var placeholders = Set<String>()
        for name in names where byName[name] == nil {
            guard policy == .placeholder else {
                throw OpenUILibraryError("Component \"\(name)\" is in the library spec but has no view (register it, or pass unsupported: .placeholder)")
            }
            placeholders.insert(name)
        }
        guard names.contains(root), byName[root]?.view != nil else {
            throw OpenUILibraryError("The root component \"\(root)\" must be registered with a view")
        }
        return Storage(parser: parser, components: byName, placeholders: placeholders, names: names, spec: spec, root: root,
                       registered: components, functions: functions, baseSpec: baseSpec, policy: policy, groups: groups,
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
    /// nil for a spec component with no registered definition (a placeholder).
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
