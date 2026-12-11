// lang-core parser/validation.ts: validateSchemaValue, validationMessage, pushValidationIssue,
// buildParamsSignature, getTypeFromSchema, getScalarTypeInfo, resolveInvalidValue
// (getSchemaDefaultValue is in Parser+Schema.swift).

/// lang-core validation.ts `ValidationIssue`: the varying parts of one message template.
enum ValidationIssue {
    case typeMismatch(expected: String, actual: String)
    case missingRequired(signature: String?)
    case nullRequired(signature: String?)
    case unknownComponent(available: [String])
    case inlineReserved
    case excessArgs(declared: Int, got: Int)
    case unknownFunction
    case queryCycle([String])
    case noRoot(NoRootReason)

    enum NoRootReason { case missing, notComponent, fallback }

    var code: OpenUIError.Code {
        switch self {
        case .typeMismatch: return .typeMismatch
        case .missingRequired: return .missingRequired
        case .nullRequired: return .nullRequired
        case .unknownComponent: return .unknownComponent
        case .inlineReserved: return .inlineReserved
        case .excessArgs: return .excessArgs
        case .unknownFunction: return .unknownFunction
        case .queryCycle: return .queryCycle
        case .noRoot: return .noRoot
        }
    }
}

/// lang-core validation.ts: validationMessage.
func validationMessage(_ component: String, _ path: String, _ issue: ValidationIssue) -> String {
    switch issue {
    case .typeMismatch(let expected, let actual): return "field \"\(path)\" expects \(expected) but got \(actual)"
    case .missingRequired(let sig): return "missing required field \"\(path)\"" + (sig.map { " — signature: \($0)" } ?? "")
    case .nullRequired(let sig): return "required field \"\(path)\" cannot be null" + (sig.map { " — signature: \($0)" } ?? "")
    case .unknownComponent(let available):
        return "Unknown component \"\(component)\" — not found in catalog or builtins" + (available.isEmpty ? "" : ". Available components: " + available.joined(separator: ", "))
    case .inlineReserved: return "\(component)() must be declared as a top-level statement, not used inline as a value"
    case .excessArgs(let declared, let got): return "\(component) takes \(declared) arg(s), got \(got) (\(got - declared) excess dropped)"
    case .unknownFunction: return "Unknown function \"@\(component)\": not a built-in or action step. The call evaluates to null"
    case .queryCycle(let cycle): return "Queries \(cycle.joined(separator: ", ")) read each other's results, so none of them can run first. They do not run"
    case .noRoot(let reason):
        switch reason {
        case .notComponent: return "root does not evaluate to a component"
        case .fallback: return "No root statement. Rendering the first statement that calls the root component \(component)"
        case .missing: return component.isEmpty ? "No root statement" : "No root statement, and no statement calls the root component \(component)"
        }
    }
}

/// lang-core validation.ts: pushValidationIssue (the error object; the caller appends it).
func validationError(_ component: String, _ path: String, _ issue: ValidationIssue, statementId: String?) -> OpenUIError {
    var severity: OpenUIError.Severity? = nil
    if case .noRoot(.fallback) = issue { severity = .warning }
    return OpenUIError(source: .parser, code: issue.code, message: validationMessage(component, path, issue),
                       statementId: statementId, component: component, path: path.isEmpty ? nil : path, severity: severity)
}

/// The result of validating a value: the value (possibly a cleaned copy; `undefined` means omit), or
/// lang-core's `INVALID`.
enum Checked { case value(PropValue), invalid }

/// lang-core validation.ts: resolveInvalidValue (default -> it; required -> INVALID; else omit).
func resolveInvalidValue(required: Bool, defaultValue: PropValue?) -> Checked {
    if let d = defaultValue { return .value(d) }
    return required ? .invalid : .value(.undefined)
}

/// lang-core validation.ts getScalarTypeInfo.
private struct ScalarTypeInfo { var expectedType: String?; var enumValues: [PropValue]? }
private func scalarTypeInfo(_ s: PropObject) -> ScalarTypeInfo {
    if let e = s.get("enum")?.arrayValue { return ScalarTypeInfo(expectedType: nil, enumValues: e.items) }
    if let c = s.get("const") { return ScalarTypeInfo(expectedType: nil, enumValues: [c]) }
    switch s.get("type")?.stringValue?.string {
    case "string": return ScalarTypeInfo(expectedType: "string", enumValues: nil)
    case "number", "integer": return ScalarTypeInfo(expectedType: "number", enumValues: nil)
    case "boolean": return ScalarTypeInfo(expectedType: "boolean", enumValues: nil)
    default: return ScalarTypeInfo(expectedType: nil, enumValues: nil)
    }
}

/// JavaScript `typeof` (functions excluded: there are none).
func jsTypeof(_ v: PropValue) -> String {
    switch v.storage {
    case .undefined: return "undefined"
    case .bool: return "boolean"
    case .number: return "number"
    case .string: return "string"
    default: return "object"
    }
}
/// lang-core validation.ts jsType (`typeof`, with "array" for arrays).
private func jsType(_ v: PropValue) -> String { v.arrayValue != nil ? "array" : jsTypeof(v) }

/// lang-core validation.ts: getTypeFromSchema (for signatures).
func typeFromSchema(_ property: PropValue?) -> String? {
    guard let p = property?.objectValue else { return nil }
    if let ref = p.get("$ref")?.stringValue?.string { return refName(ref) }
    let leaf = scalarTypeInfo(p)
    if let e = leaf.enumValues { return e.map { $0.json().string }.joined(separator: "|") }
    if let t = leaf.expectedType { return t }
    return p.get("type")?.stringValue?.string
}

/// lang-core validation.ts: buildParamsSignature (`Header(title*: string, variant: "a"|"b")`).
func buildParamsSignature(_ component: String, _ params: [ParamDef]) -> String {
    let rendered = params.map { p -> String in
        let marked = p.required ? p.name + "*" : p.name
        return typeFromSchema(p.schema).map { "\(marked): \($0)" } ?? marked
    }.joined(separator: ", ")
    return "\(component)(\(rendered))"
}

/// lang-core: isElementNode on a value. A program-built element-shaped object counts (lang-core
/// reads shapes); host data never does.
func elementOf(_ v: PropValue) -> ElementNode? {
    switch v.storage {
    case .element(let e): return e
    case .object(let o):
        guard o.origin == .program, o.get("type")?.stringValue?.string == "element",
              let typeName = o.get("typeName")?.stringValue?.string,
              let partial = o.get("partial"), case .bool(let isPartial) = partial.storage,
              let props = o.get("props") else { return nil }
        let propsObject: PropObject
        switch props.storage {
        case .object(let p): propsObject = p
        case .array(let a):
            var b = ObjectBuilder()
            for (i, x) in a.items.enumerated() { b.set(String(i), x) }
            propsObject = b.build()
        default: return nil
        }
        var dynamic = true
        if case .bool(let d)? = o.get("hasDynamicProps")?.storage { dynamic = d }
        return ElementNode(typeName: typeName, props: propsObject, statementId: o.get("statementId")?.stringValue?.string,
                           componentId: o.get("componentId")?.stringValue?.string, partial: isPartial, hasDynamicProps: dynamic)
    default: return nil
    }
}

/// The validation walk's context: the library (for component-only slots), streaming state, and
/// where issues go.
struct SchemaValidator {
    let components: [String: [ParamDef]]
    let partial: Bool
    let report: (String, String, ValidationIssue) -> Void
    /// Called when a value nests past the budget (the walk stops there).
    let depthLimit: () -> Void
    /// What the walk checks: a component's props, a call's literal arguments while the program is
    /// parsed, or a call's arguments and result when it runs.
    enum Target { case prop, literalArgument, argument }
    /// Unions are checked in props (a number or boolean in a union with a `string` case is its
    /// text) and in arguments at run time (as written: react hands a function its arguments as they
    /// are); a literal argument's union is left to the run, as lang-core leaves it unchecked.
    var target = Target.prop
    /// The library's actions, so a call to one reads as an action (`isActionList`).
    var actions: [String: CallDef] = [:]

    private func isComposite(_ s: PropObject) -> Bool { s.has("$ref") || s.has("anyOf") || s.has("oneOf") || s.has("allOf") }
    private func slotRefNames(_ s: PropObject) -> [String?] {
        let options = s.get("anyOf")?.arrayValue?.items ?? s.get("oneOf")?.arrayValue?.items ?? [PropValue(storage: .object(s))]
        return options.map { o in o.objectValue?.get("$ref")?.stringValue.map { refName($0.string) } }
    }
    private func isOnlyComponentSlot(_ s: PropObject) -> Bool {
        let names = slotRefNames(s)
        return !names.isEmpty && names.allSatisfy { $0 != nil && components[$0!] != nil }
    }

    /// lang-core validation.ts: validateSchemaValue. Never mutates; returns the value itself, a
    /// cleaned copy, or `.invalid`.
    func validate(_ value: PropValue, _ schema: PropValue?, _ component: String, _ path: String, depth: Int = 0) -> Checked {
        guard let s = schema?.objectValue else { return .value(value) }
        if value.isNullish || value.isASTNode { return .value(value) }
        if depth >= nestingLimit { depthLimit(); return .value(value) }
        if let element = elementOf(value) {
            // A component in a union of values (`string | any[]`) fits none of its cases; one with a
            // component or `any` case fits (a wrong child in a component slot is left to the slot).
            if isComposite(s) { return s.has("anyOf") || s.has("oneOf") ? validateUnion(value, s, component, path, depth) : .value(value) }
            if s.has("enum") && s.get("enum")?.arrayValue != nil || s.get("type")?.stringValue != nil || s.has("const") {
                report(component, path, .typeMismatch(expected: s.get("type")?.stringValue?.string ?? "a literal value",
                                                      actual: "component \"\(element.typeName)\""))
                return .invalid
            }
            return .value(value)
        }
        if isComposite(s) {
            if !isOnlyComponentSlot(s) { return validateUnion(value, s, component, path, depth) }
            let actual = value.arrayValue != nil ? "array" : (jsTypeof(value) == "object" ? "plain object" : jsTypeof(value))
            report(component, path, .typeMismatch(expected: slotRefNames(s).map { $0 ?? "" }.joined(separator: " | "), actual: actual))
            return .invalid
        }
        switch s.get("type")?.stringValue?.string {
        case "object": return validateObject(value, s, component, path, depth)
        case "array": return validateArray(value, s, component, path, depth)
        default: return validateLeaf(value, s, component, path) ? .invalid : .value(value)
        }
    }

    /// A union (`anyOf`/`oneOf`) is checked (native; lang-core passes any value through): the first
    /// case the value fits as written gives it (zod's first match), else the first it fits once
    /// cleaned (an array case drops the items of another type). In a component prop, a number or boolean that fits no case becomes
    /// its JavaScript text when a case is `string`; any other value that fits no case is a `type-mismatch` and
    /// invalid (Provenance deviation 18). Nothing is reported while the element streams. A named type
    /// (`$ref` alone) is not checked. A plain list of actions is data the component receives as it is,
    /// even in an `ActionExpression` prop it does not match (spec 1.0, section 6.3; lang-core checks no union).
    private func validateUnion(_ value: PropValue, _ s: PropObject, _ component: String, _ path: String, _ depth: Int) -> Checked {
        guard target != .literalArgument, let options = (s.get("anyOf") ?? s.get("oneOf"))?.arrayValue?.items else { return .value(value) }
        if isActionList(value) { return .value(value) }
        final class Issues { var count = 0 }
        let issues = Issues()
        let quiet = SchemaValidator(components: components, partial: partial, report: { _, _, _ in issues.count += 1 },
                                    depthLimit: {}, target: target, actions: actions)
        var cleaned: PropValue?
        for option in options {
            issues.count = 0
            guard case .value(let v) = quiet.validate(value, option, component, path, depth: depth + 1) else { continue }
            if issues.count == 0 { return .value(v) }
            cleaned = cleaned ?? v
        }
        if let cleaned { return .value(cleaned) }
        let type = jsTypeof(value)
        if target == .prop, type == "number" || type == "boolean", options.contains(where: { o in
            guard let o = o.objectValue else { return false }
            return o.get("type")?.stringValue?.string == "string" && !o.has("enum") && !o.has("const")
        }) {
            return .value(.string(value.jsString().string))
        }
        if partial { return .value(value) }
        report(component, path, .typeMismatch(expected: options.map { typeFromSchema($0) ?? "unknown" }.joined(separator: " | "),
                                              actual: jsType(value)))
        return .invalid
    }

    /// A non-empty list whose every item is an action: a call to a step, `Action` or a library action,
    /// or an evaluated `ActionPlan`.
    private func isActionList(_ value: PropValue) -> Bool {
        guard let items = value.arrayValue?.items, !items.isEmpty else { return false }
        return items.allSatisfy { item in
            switch item.storage {
            case .plan: return true
            case .expression(let node):
                guard case .comp(let call) = node.kind else { return false }
                return isStep(call.name) || actions[call.name] != nil
            default: return false
            }
        }
    }

    private func validateObject(_ value: PropValue, _ s: PropObject, _ component: String, _ path: String, _ depth: Int) -> Checked {
        let view = value.asData()
        guard let obj = view.objectValue else {
            report(component, path, .typeMismatch(expected: "object", actual: jsType(value)))
            return .invalid
        }
        var out: ObjectBuilder? = nil
        let props = s.get("properties")?.objectValue ?? .empty
        let required = s.get("required")?.arrayValue?.items.map { $0.jsString().string } ?? []
        var invalid = false
        if !partial {
            for key in required {
                let present = obj.get(key)
                if present == nil || present!.isNullish {
                    if let fallback = schemaDefaultValue(props.get(key)) {
                        if out == nil { out = obj.builder() }
                        out!.set(key, fallback)
                        continue
                    }
                    report(component, "\(path)/\(key)", present != nil ? .nullRequired(signature: nil) : .missingRequired(signature: nil))
                    invalid = true
                }
            }
        }
        for (key, sub) in props.pairs {
            guard let current = obj.get(key) else { continue }
            var next = validate(current, sub, component, "\(path)/\(key)", depth: depth + 1)
            if case .invalid = next {
                next = resolveInvalidValue(required: required.contains(key), defaultValue: schemaDefaultValue(sub))
                if case .invalid = next { invalid = true; continue }
            }
            guard case .value(let v) = next else { continue }
            if sameValue(v, current) { continue }
            if out == nil { out = obj.builder() }
            if v.isUndefined { out!.remove(key) } else { out!.set(key, v) }
        }
        if invalid { return .invalid }
        if let out { return .value(.object(out.build(obj.origin))) }
        return .value(value)
    }

    private func validateArray(_ value: PropValue, _ s: PropObject, _ component: String, _ path: String, _ depth: Int) -> Checked {
        guard let a = value.arrayValue else {
            report(component, path, .typeMismatch(expected: "array", actual: jsType(value)))
            return .invalid
        }
        guard let items = s.get("items"), items.objectValue != nil else { return .value(value) }
        var out: [PropValue]? = nil
        for (i, item) in a.items.enumerated() {
            let next = validate(item, items, component, "\(path)/\(i)", depth: depth + 1)
            var same = false
            if case .value(let v) = next, sameValue(v, item) { same = true }
            if !same && out == nil { out = Array(a.items[0..<i]) }
            if out != nil, case .value(let v) = next { out!.append(v) }
        }
        return .value(out.map { PropValue(storage: .array(PropArray(items: $0, origin: a.origin))) } ?? value)
    }

    /// Enum membership defers while streaming; scalar type checks stay on.
    private func validateLeaf(_ value: PropValue, _ s: PropObject, _ component: String, _ path: String) -> Bool {
        let leaf = scalarTypeInfo(s)
        if leaf.expectedType == nil && leaf.enumValues == nil { return false }
        if leaf.enumValues != nil && partial { return false }
        let actual = jsTypeof(value)
        if let options = leaf.enumValues {
            guard ["string", "number", "boolean"].contains(actual) else { return false }
            if options.contains(where: { strictEquals($0, value) }) { return false }
            report(component, path, .typeMismatch(expected: "one of [" + options.map { $0.json().string }.joined(separator: ", ") + "]",
                                                  actual: value.json().string))
            return true
        }
        if let expected = leaf.expectedType, expected != actual {
            report(component, path, .typeMismatch(expected: expected, actual: jsType(value)))
            return true
        }
        return false
    }
}

/// JavaScript `===` (SameValueZero for `includes`).
func strictEquals(_ a: PropValue, _ b: PropValue) -> Bool {
    switch (a.storage, b.storage) {
    case (.number(let x), .number(let y)): return x == y || (x.isNaN && y.isNaN)
    default: return sameValue(a, b)
    }
}

/// lang-core refName: the definition name a `$ref` points at (`#/$defs/Series` → `Series`).
private func refName(_ ref: String) -> String {
    String(ref.split(separator: "/", omittingEmptySubsequences: false).last ?? "")
}
