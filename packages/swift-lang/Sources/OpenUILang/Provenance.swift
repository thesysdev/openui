// Native only: provenance — the lang-core source this port follows, file for file, and every
// deviation from it.
//
// Upstream file -> native file (Sources/OpenUILang/):
//   parser/tokens.ts          -> Tokens.swift
//   parser/lexer.ts           -> Lexer.swift
//   parser/statements.ts      -> Statements.swift
//   parser/expressions.ts     -> Expressions.swift (Pratt parser, iterative, plus the freeze step)
//   parser/ast.ts             -> AST.swift
//   parser/builtins.ts        -> Builtins.swift (toNumber in JSCoercion.swift)
//   parser/types.ts           -> Types.swift
//   parser/validation.ts      -> SchemaValidation.swift (getSchemaDefaultValue in Parser+Schema.swift)
//   parser/enrich-errors.ts   -> EnrichErrors.swift
//   parser/materialize.ts     -> Materialize.swift
//   parser/parser.ts          -> Parser.swift (parse, buildResult, extractStatements, ...),
//                                Parser+Preprocess.swift (preprocess, stripFences, stripComments),
//                                Parser+Schema.swift (compileSchema, inlineDataRefs, compileParams),
//                                Parser+Stream.swift (createStreamParser)
//   parser/merge.ts           -> Merge.swift
//   parser/serialize.ts       -> Serialize.swift
//   runtime/evaluator.ts      -> Evaluator.swift (inline prop path in EvaluateProp.swift,
//                                stripReactiveAssign in StateField.swift)
//   runtime/evaluate-prop.ts  -> EvaluateProp.swift
//   runtime/evaluate-tree.ts  -> EvaluateTree.swift
//   runtime/store.ts          -> Store.swift
//   runtime/state-field.ts    -> StateField.swift
//   runtime/queryManager.ts   -> QueryManager.swift (declaration parts; MutationResult in Evaluator.swift)
//   library.ts (JSON reading), functions.ts, reactive.ts -> Library.swift
//   utils/validation.ts       -> RuleValidation.swift
//   native only: Depth.swift, LangText.swift, PropValue.swift, OrderedJSON.swift, JSCoercion.swift,
//                RegExpMatcher.swift, Provenance.swift, Readme.swift
//
// Deviations from lang-core 1.2 (each with its reason):
//  1. Own properties only: member and index reads, validator, function and
//     component lookups read own keys. `constructor`, `toString`, `hasOwnProperty` and `__proto__` are
//     ordinary names; inherited members read as null (lang-core: `d.toString` is a function). A literal
//     `__proto__` key in a program object is never an own key and is never readable (lang-core reads
//     `o.__proto__` / `o.__proto__.a` through Object.fromEntries). Host-built objects keep a
//     `__proto__` key like any other.
//  2. Host values are inert: state passed in, query and mutation results, function returns and decoded
//     JSON are never read as an element, plan, binding or AST by their shape (lang-core reads shapes).
//  3. `@Each` substitutes the loop item itself (keeping identity and origin), not `toLiteralAST(item)`:
//     two reads of one item compare equal with `==` (lang-core: two literal copies, unequal).
//  4. One depth budget (`nestingLimit`, 128): deeper parts become null with a `depth-limit` diagnostic
//     (lang-core overflows the JavaScript stack). Request and library JSON share the budget. The parser
//     reports one `depth-limit` per statement (with its statementId); evaluation reports one per prop
//     and evaluation pass (with the element's statementId and component) (decision shared with the
//     Kotlin parser).
//  5. Stream = batch at the end (lang-core's streaming scan can end a statement where its batch
//     parser does not): statement ends come from the batch splitter, except a trailing redefinition
//     that still needs closing (fixture 006).
//  6. State defaults: an object default is data even when its `k` names an AST kind (lang-core
//     reads it as an expression); an unknown component called in a default's own text is
//     attributed to the state (lang-core attributes it to the entry statement).
//  7. Merge reachability follows `$state` reads into their defaults (lang-core removes statements
//     only a state default reads), and the source is read with comments and fences removed.
//  8. `serialize()` prints the program's statements, not the evaluated tree (lang-core's
//     serializer fails the property/roundtrip/* checks).
//  9. `pattern` rules run on RegExpMatcher.swift: patterns nesting groups deeper than 32 are rejected
//     (deeper nesting does not fit 60% of a 512 KiB stack unoptimized), and an exhausted work budget
//     passes the rule (JavaScript may answer false there). The budget is min(50,000 × (input UTF-16
//     length + 1), 2,000,000) units: one per instruction, plus the size of every state copy and of every
//     memo key, so time and memo memory stay bounded for wide patterns too.
// 10. `url` rules approximate WHATWG `new URL` with Foundation `URL`.
// 11. Messages that are ours: `@Name: no implementation registered` (a library function the host did
//     not register is a runtime error at call time), the `depth-limit` messages, `unknown-action-step`.
// 12. Data plans (`{steps: [...]}` built by the program) become typed `ActionPlan`s at evaluation;
//     steps of known kinds are typed, others `ActionStep.unknown`; forged `custom_action` data steps
//     are dropped (lang-core ownSteps). Caveats: the typed plan is not the original object (a host
//     persisting the tree stores the typed plan's lang-core form, `{steps: [...]}` with lang-core step
//     objects); a data step whose fields have other types than lang-core's typed steps (a numeric
//     `url`) stays `.unknown` and keeps its raw data; extra keys on a data step are not kept.
//     Program-built `{__reactive: "assign", target, expr}` data is a binding, as lang-core reads it.
// 13. Renderer API additions: `OpenUIError.Code.sizeLimit`, `PropValue.toJSString()`, `PropValue.isAbsent`,
//     public initializers of PropObject/PropArray (host data), ParamDef, Meta, Query/Mutation info and
//     nodes, `QueryNode.cacheKey` (lang-core buildCacheKey), public `nestingLimit`.
//     Later: `PropObject.entries` / `isEmpty`, `ParseResult.statementIds`, `PropValue.string/text/
//     number/bool/list/record`, public `ActionPlan` / `ReactiveAssign` initializers, `OpenUIError` as
//     `LocalizedError`.
// 14. Object keys are Swift `String`s: two keys that differ only in unpaired surrogates (`"\uD800"`
//     vs `"\uD801"`) both become U+FFFD and collide (string values keep exact UTF-16).
// 15. Plans and bindings compare by identity in the language's `==`, as JavaScript objects do; Swift
//     `==` on `PropValue` is structural.
// 16. A `+` result longer than 16,777,216 code units ends the prop's evaluation as V8's RangeError does
//     past its own limit of 536,870,888 (`Evaluating prop … failed: Invalid string length`, the raw prop
//     kept): a doubling chain cannot allocate gigabytes on a phone.
// 17. Shared subtrees (a statement used many times) are walked once where the walk only collects
//     names or flags; literal/AST conversions, state defaults, `$ref` inlining, numeric built-ins and the
//     evaluation of shared values and elements memoize shared parts (depth-aware: a result is reused only
//     at its depth or shallower). The output equals lang-core's, without its exponential work. Not
//     memoized, as in lang-core: an expression that builds arrays or objects (each evaluation makes new
//     objects, which `==` tells apart), so a doubling chain of such expressions stays exponential, and
//     the canonical output of a shared tree is encoded in full.
// 18. `meta.unresolved` lists each name once (lang-core repeats a name per occurrence, which grows
//     exponentially on a shared chain; the verifier compares it as a set).

/// The lang-core release and checkout this library follows.
public enum Provenance {
    public static let langCoreVersion = "1.2.0"
    public static let langCoreCommit = "535359c3507c4cf7e3c1d45ec6b624b141828d78"
}
