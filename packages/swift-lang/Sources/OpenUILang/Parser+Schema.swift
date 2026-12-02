// lang-core parser/parser.ts: compileSchema, inlineDataRefs, compileParams (on the depth budget).

/// lang-core `ParamMap` plus its `callDefs`: the compiled library schema.
struct CompiledSchema: Sendable {
    /// Component name -> params, in `$defs` order.
    let components: [String: [ParamDef]]
    let componentOrder: [String]
    /// The call registry: built-ins plus the library's functions and actions.
    let callDefs: [String: CallDef]
    /// The library's actions only (lang-core `context.actions`).
    let actions: [String: CallDef]
    let functions: [String: CallDef]
}

private func isZodHoistedName(_ name: String) -> Bool {
    guard name.hasPrefix("__schema") else { return false }
    let rest = name.dropFirst(8)
    return !rest.isEmpty && rest.allSatisfy { $0.isASCII && $0.isNumber }
}

/// lang-core parser.ts: compileSchema.
func compileSchema(_ schema: PropObject) throws(OpenUIError) -> CompiledSchema {
    let properties = schema.get("properties")?.objectValue
    let componentNames = properties.map { Set($0.keys) }
    let defsObject = schema.get("$defs")?.objectValue ?? .empty
    let actionsObject = schema.get("actions")?.objectValue ?? .empty
    let functionsObject = schema.get("functions")?.objectValue ?? .empty
    // Action $defs and named prop types are data shapes, never components.
    var actionNames: Set<String> = ["ActionExpression", "OpenUrl", "ToAssistant"]
    actionNames.formUnion(actionsObject.keys)
    var dataDefs: [String: PropValue] = [:]
    for (name, body) in defsObject.pairs {
        if isZodHoistedName(name) { continue }
        let isData = componentNames.map { !$0.contains(name) } ?? actionNames.contains(name)
        if isData { dataDefs["#/$defs/" + name] = body }
    }
    var components: [String: [ParamDef]] = [:], order: [String] = []
    for (name, def) in defsObject.pairs {
        if let names = componentNames { if !names.contains(name) { continue } }
        else if dataDefs["#/$defs/" + name] != nil { continue }
        if components[name] == nil { order.append(name) }
        components[name] = try compileParams(def, dataDefs)
    }
    var callDefs = builtinCalls, functions: [String: CallDef] = [:], actions: [String: CallDef] = [:]
    for (name, fn) in functionsObject.pairs {
        let params = fn.objectValue?.get("params") ?? .undefined
        let def = CallDef(kind: .function, params: try compileParams(params, dataDefs), builtin: false, lazy: false,
                          schema: params.objectValue, returns: fn.objectValue?.get("returns"))
        callDefs[name] = def; functions[name] = def
    }
    for (name, action) in actionsObject.pairs {
        let params = action.objectValue?.get("params") ?? .undefined
        let def = CallDef(kind: .action, params: try compileParams(params, dataDefs), builtin: false, lazy: false,
                          schema: params.objectValue, returns: nil)
        callDefs[name] = def; actions[name] = def
    }
    return CompiledSchema(components: components, componentOrder: order, callDefs: callDefs, actions: actions, functions: functions)
}

/// lang-core parser.ts: compileParams (property order is positional order).
private func compileParams(_ def: PropValue, _ defs: [String: PropValue]) throws(OpenUIError) -> [ParamDef] {
    guard let d = def.objectValue else { return [] }
    let properties = d.get("properties")?.objectValue ?? .empty
    let required = Set(d.get("required")?.arrayValue?.items.compactMap { $0.stringValue?.string } ?? [])
    var out: [ParamDef] = []
    for (key, raw) in properties.pairs {
        var memo: [String: (value: PropValue, depth: Int)] = [:]
        let schema = defs.isEmpty ? raw : try inlineDataRefs(raw, defs, [], depth: 0, memo: &memo)
        out.append(ParamDef(name: key, required: required.contains(key), defaultValue: schemaDefaultValue(schema), schema: schema))
    }
    return out
}

/// lang-core parser.ts: inlineDataRefs. `{$ref: "#/$defs/Format", default: "x"}` becomes the data
/// def's body plus the keys beside the `$ref`; a def already being inlined on this path stays a `$ref`.
private func inlineDataRefs(_ node: PropValue, _ defs: [String: PropValue], _ inlining: Set<String>, depth: Int,
                            memo: inout [String: (value: PropValue, depth: Int)]) throws(OpenUIError) -> PropValue {
    if depth >= nestingLimit { throw OpenUIError.depthLimit(.parser, statementId: nil, component: "library") }
    if let a = node.arrayValue {
        var changed = false
        var items: [PropValue] = []
        for item in a.items {
            let next = try inlineDataRefs(item, defs, inlining, depth: depth + 1, memo: &memo)
            if !sameValue(next, item) { changed = true }
            items.append(next)
        }
        return changed ? PropValue(storage: .array(PropArray(items: items, origin: a.origin))) : node
    }
    guard let o = node.objectValue else { return node }
    if let ref = o.get("$ref")?.stringValue?.string {
        guard let body = defs[ref], !inlining.contains(ref) else { return node }
        var next = inlining
        next.insert(ref)
        // A def reached again with the same open defs inlines the same way (diamond $refs stay linear).
        let key = ref + "\u{1}" + next.sorted().joined(separator: "\u{0}")
        let inlined: PropValue
        if let done = memo[key], depth <= done.depth { inlined = done.value } else {
            inlined = try inlineDataRefs(body, defs, next, depth: depth + 1, memo: &memo)
            memo[key] = (inlined, depth)
        }
        var b = ObjectBuilder()
        if let bo = inlined.objectValue { for (k, v) in bo.pairs { b.set(k, v) } }
        else if let ba = inlined.arrayValue { for (i, v) in ba.items.enumerated() { b.set(String(i), v) } }
        for (k, v) in o.pairs where k != "$ref" { b.set(k, v) }
        return .object(b.build(o.origin))
    }
    var changed = false
    var b = o.builder()
    for (k, v) in o.pairs {
        let next = try inlineDataRefs(v, defs, inlining, depth: depth + 1, memo: &memo)
        if !sameValue(next, v) { changed = true; b.set(k, next) }
    }
    return changed ? .object(b.build(o.origin)) : node
}

/// `Object.is` for values: identity for containers.
func sameValue(_ a: PropValue, _ b: PropValue) -> Bool {
    switch (a.storage, b.storage) {
    case (.undefined, .undefined), (.null, .null): return true
    case (.bool(let x), .bool(let y)): return x == y
    case (.number(let x), .number(let y)): return x.bitPattern == y.bitPattern || (x.isNaN && y.isNaN)
    case (.string(let x), .string(let y)): return x == y
    case (.array(let x), .array(let y)): return x === y
    case (.object(let x), .object(let y)): return x === y
    case (.element(let x), .element(let y)): return x === y
    case (.expression(let x), .expression(let y)): return x === y
    case (.binding(let x), .binding(let y)): return x.target == y.target && x.expr === y.expr
    case (.plan(let x), .plan(let y)): return x == y
    default: return false
    }
}

/// lang-core validation.ts: getSchemaDefaultValue (nil when the fragment has no own `default`).
func schemaDefaultValue(_ property: PropValue?) -> PropValue? {
    guard let o = property?.objectValue else { return nil }
    guard let d = o.get("default"), !d.isUndefined else { return nil }
    return d
}
