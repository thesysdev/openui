// lang-core parser/enrich-errors.ts: enrichErrors, buildSignatureHint. Applied once when a parse
// result is built, so `ParseResult.meta.errors` already carries the hints (no deprecated second step).

/// lang-core enrich-errors.ts: buildSignatureHint ("Signature: Header(title*, subtitle) — * marks required").
private func signatureHint(_ component: String, _ def: PropObject?) -> String? {
    guard let properties = def?.get("properties")?.objectValue else { return nil }
    let required = Set(def?.get("required")?.arrayValue?.items.compactMap { $0.stringValue?.string } ?? [])
    let params = properties.keys.map { required.contains($0) ? "\($0)*" : $0 }.joined(separator: ", ")
    return "Signature: \(component)(\(params)) — * marks required"
}

/// lang-core enrich-errors.ts: enrichErrors (the hint for one parser error).
func enrichError(_ error: OpenUIError, _ library: Library) -> OpenUIError {
    let component = error.component ?? ""
    switch error.code {
    case .unknownComponent where !library.componentNames.isEmpty:
        return error.with(hint: "Available components: " + library.componentNames.joined(separator: ", "))
    case .missingRequired, .nullRequired:
        return error.with(hint: signatureHint(component, library.storage.defs.get(component)?.objectValue))
    case .inlineReserved:
        return error.with(hint: "Declare as a top-level statement: myVar = \(component)(...)")
    default:
        return error
    }
}
