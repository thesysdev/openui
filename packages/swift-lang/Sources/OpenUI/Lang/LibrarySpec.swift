// react-lang library.ts `toSpec()` / `toJSONSchema()` and lang-core's prompt signature
// (zod -> JSON Schema as zod v4 `toJSONSchema` writes it for react-ui's openuiLibrary): the
// LibrarySpec JSON the parser reads, generated from OpenUIComponentDefinition declarations, and the merge
// of registered components into a server-provided spec.
import OpenUILang

enum LibrarySpec {
    static let schemaURI = "https://json-schema.org/draft/2020-12/schema"

    // MARK: Generation

    /// The whole LibrarySpec for `components` (in order) with `root`, plus library functions and
    /// actions (react-lang `createLibrary({functions, actions})`).
    static func spec(_ components: [OpenUIComponentDefinition], placeholders: [String], root: String,
                     groups: [OpenUIComponentGroup] = [], functions: [CallSpec] = [], actions: [CallSpec] = [],
                     tools: [CallSpec] = []) -> PropValue {
        var signatures: [(String, PropValue)] = []
        var properties: [(String, PropValue)] = []
        for c in components {
            // The description is always written, also when empty, as react-lang's toSpec does.
            let entry: [(String, PropValue)] = [("signature", .string(signature(c))), ("description", .string(c.description))]
            signatures.append((c.name, .record(entry)))
            properties.append((c.name, ref(c.name)))
        }
        // Names the registered props refer to but nothing registers: components drawn as nothing
        // (never data shapes, so a component-only slot keeps rejecting data).
        for name in placeholders {
            signatures.append((name, .record([("signature", .string(name + "()"))])))
            properties.append((name, ref(name)))
        }
        let schema: PropValue = .record([
            ("$schema", .string(schemaURI)), ("type", .string("object")),
            ("properties", .record(properties)),
            ("required", .list((components.map(\.name) + placeholders).map { .string($0) })),
            ("additionalProperties", .bool(false)),
            ("$defs", .record(definitions(components, placeholders: placeholders))),
        ] + callSchemas("functions", functions) + callSchemas("actions", actions))
        var top: [(String, PropValue)] = [("root", .string(root)), ("components", .record(signatures))]
        if !groups.isEmpty {
            top.append(("componentGroups", .list(groups.map { g in
                var pairs: [(String, PropValue)] = [("name", .string(g.name)), ("components", .list(g.components.map { .string($0) }))]
                if !g.notes.isEmpty { pairs.append(("notes", .list(g.notes.map { .string($0) }))) }
                return .record(pairs)
            })))
        }
        if !functions.isEmpty { top.append(("functions", .record(functions.map { ($0.name, callEntry($0)) }))) }
        if !actions.isEmpty { top.append(("actions", .record(actions.map { ($0.name, callEntry($0)) }))) }
        if !tools.isEmpty { top.append(("tools", .list(tools.map(toolSpec)))) }
        top.append(("schema", schema))
        return .record(top)
    }

    /// `$defs` in the order zod's `toJSONSchema` writes them: a depth-first walk from the components
    /// in order, each definition written where it is first referenced (a component's def comes
    /// before the defs its props reach). `ActionExpression` appears only when a
    /// prop refers to it, as in lang-core.
    static func definitions(_ components: [OpenUIComponentDefinition], placeholders: [String]) -> [(String, PropValue)] {
        let byName = Dictionary(components.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        let stubs = Set(placeholders)
        var defs: [(String, PropValue)] = []
        var seen = Set<String>()
        func visitComponent(_ name: String) {
            guard seen.insert(name).inserted else { return }
            if let c = byName[name] {
                let at = defs.count
                defs.append((name, .null))
                c.props.forEach { visit($0.type) }
                defs[at].1 = definition(c)
            } else if stubs.contains(name) {
                defs.append((name, .record([("type", .string("object")), ("properties", .record([])), ("id", .string(name))])))
            }
        }
        func visit(_ type: OpenUIPropType) {
            switch type {
            case .string, .number, .bool, .any, .choice, .literal: return
            case .action:
                if seen.insert("ActionExpression").inserted { defs.append(("ActionExpression", actionExpression)) }
            case .component(let names): names.forEach(visitComponent)
            case .array(let item), .record(let item): visit(item)
            case .union(let types): types.forEach(visit)
            case .object(let fields): fields.forEach { visit($0.type) }
            case .named(let name, let inner):
                // Where first referenced, before what it reaches (as a component's def).
                guard seen.insert(name).inserted else { return }
                let at = defs.count
                defs.append((name, .null))
                visit(inner)
                defs[at].1 = namedDefinition(name, inner)
            }
        }
        components.forEach { visitComponent($0.name) }
        placeholders.forEach(visitComponent)
        return defs
    }

    /// A library function or action: its name, params in positional order, and a function's result.
    struct CallSpec {
        let name: String
        let description: String
        let params: [OpenUIProp]
        let returns: OpenUIPropType?
    }

    /// The `components`-style entry of a function or action: `{signature, description}`
    /// (lang-core `schemaSignature`: `Percent(part: number, total: number) → number`).
    static func callEntry(_ c: CallSpec) -> PropValue {
        var text = "\(c.name)(\(c.params.map(field).joined(separator: ", ")))"
        if let returns = c.returns { text += " \u{2192} " + typeText(returns) }
        return .record([("signature", .string(text)), ("description", .string(c.description))])
    }

    /// lang-core `ToolSpec` (prompt.ts): `{name, description?, inputSchema, outputSchema}`, the
    /// schemas inline (no `$ref`): a param is optional when it is absent from `required`; a tool
    /// with no result has the output schema `{}`.
    static func toolSpec(_ c: CallSpec) -> PropValue {
        var pairs: [(String, PropValue)] = [("name", .string(c.name))]
        if !c.description.isEmpty { pairs.append(("description", .string(c.description))) }
        pairs.append(("inputSchema", toolSchema(.object(c.params))))
        pairs.append(("outputSchema", toolSchema(c.returns ?? .any)))
        return .record(pairs)
    }

    /// A tool's data schema: as `schema(_:)`, but written as MCP tool schemas are (the shared
    /// fixture's react-lang spec): a field with a default is optional (not in `required`), objects
    /// carry no `additionalProperties`, and an argument's or result field's `///` comment is its
    /// `description` (the prompt does not print it). Tools take
    /// and return data only (no components or actions: the library checks that).
    static func toolSchema(_ type: OpenUIPropType) -> PropValue {
        switch type {
        case .array(let item): return .record([("type", .string("array")), ("items", toolSchema(item))])
        case .union(let types): return .record([("anyOf", .list(types.map(toolSchema)))])
        case .record(let value):
            return .record([("type", .string("object")), ("propertyNames", .record([("type", .string("string"))])),
                            ("additionalProperties", toolSchema(value))])
        case .object(let fields):
            var pairs: [(String, PropValue)] = [("type", .string("object")),
                                                ("properties", .record(fields.map { f in
                                                    var schema = toolSchema(f.type)
                                                    if case .object(let o) = schema.kind {
                                                        var entries = o.entries.map { ($0.key, $0.value) }
                                                        if let value = f.defaultValue { entries.insert(("default", value), at: 0) }
                                                        if let text = f.description { entries.append(("description", .string(text))) }
                                                        schema = .record(entries)
                                                    }
                                                    return (f.name, schema)
                                                }))]
            let required = fields.filter { $0.isRequired && $0.defaultValue == nil }.map { PropValue.string($0.name) }
            if !required.isEmpty { pairs.append(("required", .list(required))) }
            return .record(pairs)
        case .named(_, let inner): return toolSchema(inner)
        case .string, .number, .bool, .any, .choice, .literal, .action, .component: return schema(type)
        }
    }

    /// `schema.functions` / `schema.actions`: `{description, params, returns?}` per call.
    static func callSchemas(_ key: String, _ calls: [CallSpec]) -> [(String, PropValue)] {
        guard !calls.isEmpty else { return [] }
        return [(key, .record(calls.map { c in
            var pairs: [(String, PropValue)] = [("description", .string(c.description)), ("params", schema(.object(c.params)))]
            if let returns = c.returns { pairs.append(("returns", schema(returns))) }
            return (c.name, .record(pairs))
        }))]
    }

    /// `$defs.<Name>` of a named type: its schema with `id` last (zod's registry metadata).
    static func namedDefinition(_ name: String, _ type: OpenUIPropType) -> PropValue {
        guard case .object(let o) = schema(type).kind else { return .record([("id", .string(name))]) }
        return .record(o.entries.map { ($0.key, $0.value) } + [("id", .string(name))])
    }

    /// `$defs.<Name>`: an object schema with the props in order.
    static func definition(_ c: OpenUIComponentDefinition) -> PropValue {
        var pairs: [(String, PropValue)] = [("type", .string("object")),
                                            ("properties", .record(c.props.map { ($0.name, schema($0)) }))]
        let required = c.props.filter { $0.isRequired || $0.defaultValue != nil }.map { PropValue.string($0.name) }
        if !required.isEmpty { pairs.append(("required", .list(required))) }
        pairs.append(("additionalProperties", .bool(false)))
        pairs.append(("id", .string(c.name)))
        if !c.description.isEmpty { pairs.append(("description", .string(c.description))) }
        return .record(pairs)
    }

    /// One prop's schema; a default comes first, then an array's `minItems`, as zod writes them;
    /// a description (zod `.describe()`) last.
    static func schema(_ p: OpenUIProp) -> PropValue {
        let body = schema(p.type)
        guard p.defaultValue != nil || p.minItems != nil || p.description != nil, case .object(let o) = body.kind else { return body }
        var head: [(String, PropValue)] = []
        if let value = p.defaultValue { head.append(("default", value)) }
        if let n = p.minItems, case .array = p.type { head.append(("minItems", .number(Double(n)))) }
        var tail: [(String, PropValue)] = []
        if let text = p.description { tail.append(("description", .string(text))) }
        return .record(head + o.entries.map { ($0.key, $0.value) } + tail)
    }

    static func schema(_ type: OpenUIPropType) -> PropValue {
        switch type {
        case .string: return .record([("type", .string("string"))])
        case .number: return .record([("type", .string("number"))])
        case .bool: return .record([("type", .string("boolean"))])
        case .any: return .record([])
        case .action: return ref("ActionExpression")
        case .choice(let values): return .record([("type", .string("string")), ("enum", .list(values.map { .string($0) }))])
        case .literal(let value):
            let kind = value.numberValue != nil ? "number" : value.boolValue != nil ? "boolean" : "string"
            return .record([("type", .string(kind)), ("const", value)])
        case .component(let names):
            let refs = names.map(ref)
            return refs.count == 1 ? refs[0] : .record([("anyOf", .list(refs))])
        case .array(let item): return .record([("type", .string("array")), ("items", schema(item))])
        case .union(let types): return .record([("anyOf", .list(types.map { schema($0) }))])
        case .record(let value):
            return .record([("type", .string("object")), ("propertyNames", .record([("type", .string("string"))])),
                            ("additionalProperties", schema(value))])
        case .object(let fields):
            var pairs: [(String, PropValue)] = [("type", .string("object")),
                                                ("properties", .record(fields.map { ($0.name, schema($0)) }))]
            let required = fields.filter { $0.isRequired || $0.defaultValue != nil }.map { PropValue.string($0.name) }
            if !required.isEmpty { pairs.append(("required", .list(required))) }
            pairs.append(("additionalProperties", .bool(false)))
            return .record(pairs)
        case .named(let name, _): return ref(name)
        }
    }

    /// The prompt signature: `Name(prop: type, optional?: type, ...)` (lang-core signature.ts
    /// `buildSignature`).
    static func signature(_ c: OpenUIComponentDefinition) -> String {
        "\(c.name)(\(c.props.map(field).joined(separator: ", ")))"
    }

    /// `name: type` or `name?: type` (a prop with a default is optional, as zod `.default()`),
    /// `$binding<type>` for a bindable one.
    static func field(_ p: OpenUIProp) -> String {
        let type = p.isBindable ? "$binding<\(typeText(p.type))>" : typeText(p.type)
        return "\(p.name)\(p.isOptionalInSignature ? "?" : ""): \(type)"
    }

    static func typeText(_ type: OpenUIPropType) -> String {
        switch type {
        case .string: return "string"
        case .number: return "number"
        case .bool: return "boolean"
        case .any: return "any"
        case .action: return "ActionExpression"
        case .choice(let values): return values.map { "\"\($0)\"" }.joined(separator: " | ")
        case .literal(let value): return value.stringValue.map { "\"\($0)\"" } ?? value.jsonString
        case .component(let names): return names.joined(separator: " | ")
        case .array(let item):
            // lang-core: a union item is parenthesized (`(a | b)[]`, `(a | b)[][]`); a component
            // union is a zod union of refs.
            let inner = typeText(item)
            switch item {
            case .union, .named(_, .union): return "(\(inner))[]"
            case .component(let names) where names.count > 1: return "(\(inner))[]"
            default: return inner + "[]"
            }
        case .union(let types): return types.map(typeText).joined(separator: " | ")
        case .record(let value): return "Record<string, \(typeText(value))>"
        case .object(let fields):
            return "{" + fields.map(field).joined(separator: ", ") + "}"
        case .named(let name, _): return name
        }
    }

    static func ref(_ name: String) -> PropValue { .record([("$ref", .string("#/$defs/" + name))]) }

    /// lang-core's ActionExpression data def (what react-lang's toJSONSchema adds).
    static let actionExpression: PropValue = .record([
        ("anyOf", .list([
            .record([("type", .string("object")),
                     ("properties", .record([("type", .record([("type", .string("string")), ("const", .string("open_url"))])),
                                             ("url", .record([("type", .string("string"))]))])),
                     ("required", .list([.string("type"), .string("url")])), ("additionalProperties", .bool(false))]),
            .record([("type", .string("object")),
                     ("properties", .record([("type", .record([("type", .string("string")), ("const", .string("continue_conversation"))])),
                                             ("context", .record([("type", .string("string"))]))])),
                     ("required", .list([.string("type")])), ("additionalProperties", .bool(false))]),
            .record([("type", .string("object")),
                     ("properties", .record([("type", .record([("type", .string("string"))])),
                                             ("params", .record([("type", .string("object")),
                                                                 ("propertyNames", .record([("type", .string("string"))])),
                                                                 ("additionalProperties", .record([]))]))])),
                     ("required", .list([.string("type")])), ("additionalProperties", .bool(false))]),
        ])),
        ("id", .string("ActionExpression")),
    ])

    /// The `.named` types inside `types`, with each one's schema text (to tell two apart).
    static func namedTypes(_ types: [OpenUIPropType]) -> [(String, String)] {
        var out: [(String, String)] = []
        func visit(_ t: OpenUIPropType) {
            switch t {
            case .string, .number, .bool, .action, .any, .choice, .literal, .component: return
            case .array(let item), .record(let item): visit(item)
            case .union(let types): types.forEach(visit)
            case .object(let fields): fields.forEach { visit($0.type) }
            case .named(let name, let inner):
                out.append((name, namedDefinition(name, inner).jsonString))
                visit(inner)
            }
        }
        types.forEach(visit)
        return out
    }

    /// Component names the props refer to, in first-seen order.
    static func references(_ components: [OpenUIComponentDefinition]) -> [String] {
        var out: [String] = []
        func visit(_ t: OpenUIPropType) {
            switch t {
            case .string, .number, .bool, .action, .any, .choice, .literal: return
            case .component(let names): for n in names where !out.contains(n) { out.append(n) }
            case .array(let item), .record(let item): visit(item)
            case .union(let types): types.forEach(visit)
            case .object(let fields): fields.forEach { visit($0.type) }
            case .named(_, let inner): visit(inner)
            }
        }
        for c in components { c.props.forEach { visit($0.type) } }
        return out
    }

    // MARK: Slot resolution

    /// `components` with every component list resolved against the names the spec defines: names
    /// nothing registers are dropped, so the spec has no empty stub components. A list left with no
    /// names keeps its original names (they stay placeholders).
    static func resolvingSlots(_ components: [OpenUIComponentDefinition], known: Set<String>) -> [OpenUIComponentDefinition] {
        components.map { c in
            c.mappingComponentLists { names in
                let kept = names.filter(known.contains)
                return kept.isEmpty ? names : kept
            }
        }
    }

    // MARK: Merge into a server-provided spec

    /// The component names a spec defines (its `schema.properties`, else `components`).
    static func componentNames(_ spec: PropValue) -> [String] {
        if let props = spec[key: "schema"]?[key: "properties"], case .object(let o) = props.kind { return o.keys }
        if let comps = spec[key: "components"], case .object(let o) = comps.kind { return o.keys }
        return []
    }

    /// The prop names `$defs.<name>` declares, in order (nil when it is not defined).
    static func propNames(_ spec: PropValue, _ name: String) -> [String]? {
        guard let def = spec[key: "schema"]?[key: "$defs"]?[key: name] else { return nil }
        if let props = def[key: "properties"], case .object(let o) = props.kind { return o.keys }
        return []
    }

    /// `spec` with `extra` added (signature, `schema.properties`, `schema.required`, `$defs`).
    static func merging(_ spec: PropValue, _ extra: [OpenUIComponentDefinition]) -> PropValue {
        guard !extra.isEmpty, case .object(let top) = spec.kind else { return spec }
        func adding(_ value: PropValue?, _ pairs: [(String, PropValue)]) -> PropValue {
            let existing: [(String, PropValue)] = { if case .object(let o)? = value?.kind { return o.entries.map { ($0.key, $0.value) } }; return [] }()
            return .record(existing + pairs)
        }
        let schema = spec[key: "schema"]
        var schemaPairs: [(String, PropValue)] = { if case .object(let o)? = schema?.kind { return o.entries.map { ($0.key, $0.value) } }; return [] }()
        func replace(_ key: String, _ value: PropValue) {
            if let i = schemaPairs.firstIndex(where: { $0.0 == key }) { schemaPairs[i].1 = value } else { schemaPairs.append((key, value)) }
        }
        replace("properties", adding(schema?[key: "properties"], extra.map { ($0.name, ref($0.name)) }))
        replace("$defs", adding(schema?[key: "$defs"], extra.map { ($0.name, definition($0)) }))
        if let required = schema?[key: "required"]?.arrayValue { replace("required", .list(required + extra.map { .string($0.name) })) }
        let signatures = extra.map { c -> (String, PropValue) in
            // The description is always written, also when empty, as react-lang's toSpec does.
            let entry: [(String, PropValue)] = [("signature", .string(signature(c))), ("description", .string(c.description))]
            return (c.name, .record(entry))
        }
        var pairs = top.entries.map { ($0.key, $0.value) }
        func set(_ key: String, _ value: PropValue) {
            if let i = pairs.firstIndex(where: { $0.0 == key }) { pairs[i].1 = value } else { pairs.append((key, value)) }
        }
        set("components", adding(spec[key: "components"], signatures))
        set("schema", .record(schemaPairs))
        return .record(pairs)
    }

    /// Builds the parser's library from spec JSON.
    static func parserLibrary(_ spec: PropValue, functions: [String: OpenUIFunctionImplementation]) throws(OpenUIError) -> LangLibrary {
        try Library(json: spec.json(), functions: functions)
    }

    static func parse(_ json: String) throws(OpenUIError) -> PropValue {
        try PropValue(json: LangText(json))
    }
}

extension OpenUIPropType {
    /// This type with every component list passed through `transform`.
    func mappingComponentLists(_ transform: ([String]) -> [String]) -> OpenUIPropType {
        switch self {
        case .string, .number, .bool, .action, .any, .choice, .literal: return self
        case .component(let names): return .component(transform(names))
        case .array(let item): return .array(item.mappingComponentLists(transform))
        case .record(let item): return .record(item.mappingComponentLists(transform))
        case .union(let types): return .union(types.map { $0.mappingComponentLists(transform) })
        case .object(let fields): return .object(fields.map { $0.mappingComponentLists(transform) })
        case .named(let name, let inner): return .named(name, inner.mappingComponentLists(transform))
        }
    }
}

extension OpenUIProp {
    func mappingComponentLists(_ transform: ([String]) -> [String]) -> OpenUIProp {
        guard type.holdsComponents else { return self }
        return OpenUIProp(name, type.mappingComponentLists(transform), required: isRequired, default: defaultValue,
                          bindable: isBindable, limit: limit, minItems: minItems, description: description)
    }
}

extension OpenUIComponentDefinition {
    /// This component with the component lists of its props passed through `transform`.
    func mappingComponentLists(_ transform: ([String]) -> [String]) -> OpenUIComponentDefinition {
        guard props.contains(where: { $0.type.holdsComponents }) else { return self }
        return OpenUIComponentDefinition(name: name, description: description, props: props.map { $0.mappingComponentLists(transform) },
                               role: role, view: view)
    }
}
