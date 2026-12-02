// Native only: the module README.
//
// # OpenUILang
//
// A native Swift port of `@openuidev/lang-core` 1.2 (parser and headless runtime) for renderers.
// Swift 6 ready (every public type is Sendable); Foundation only; no threads are created.
//
// ## Quick start (compiled and run in Tests/OpenUILangTests/QuickStartTests.swift)
//
// ```swift
// let library = try Library(json: LangText(libraryJSON), functions: [
//     "Upper": LibraryFunction { args in PropValue(.string(LangText((args["text"]?.toJSString().string ?? "").uppercased()))) },
// ])
// var stream = library.stream()
// var result = stream.push("root = Stack([Input(\"name\", \"\", $name)])\n")
// result = stream.finish()
//
// var store = Store()
// store.initialize(defaults: result.stateDeclarations, persisted: .empty)
// let ctx = EvaluationContext(state: store.snapshot, reportError: { error in print(error.message) })
// let tree = result.evaluateRoot(ctx)                     // ElementNode? with evaluated props
//
// // A user edit through a `$binding` prop:
// if case .binding(let binding)? = someProp.kind {
//     store.set(binding.target, result.setValue(binding, to: PropValue(.string("Ada")), ctx))
// }
// // An EDIT from the model:
// let merged = mergeStatements(currentSource, patch)
// ```
//
// Actions are typed: `ActionPlan.steps` of `ActionStep` (`.set` carries `valueAST`; run it with
// `result.evaluate(valueAST, ctx)`). Queries: `result.toQueryNode(info, ctx)` gives the tool call and
// `cacheKey`; pass results back through `EvaluationContext.queryResults`. Form rules:
// `validate(value, parseStructuredRules(rules))` returns lang-core's message or nil.
//
// ## Limits and deviations
//
// Nesting is limited to `nestingLimit` (128) levels everywhere; deeper parts are null with a
// `depth-limit` diagnostic. Reads are own-property only; host values are inert data. The full list of
// deviations from lang-core, with reasons, is in Provenance.swift.
