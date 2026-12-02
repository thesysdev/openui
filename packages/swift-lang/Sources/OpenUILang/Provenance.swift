// Native only: provenance — the lang-core source this port follows, file for file, and every
// deviation from it.
//
// Each file names the lang-core file and functions it ports in its first line.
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
//  9. `pattern` rules run on RegExpMatcher.swift: group nesting deeper than 32 is rejected, and an
//     exhausted work budget (bounded by the input length) passes the rule.
// 10. `url` rules approximate WHATWG `new URL` with Foundation `URL`.
// 11. Messages that are ours: `@Name: no implementation registered` (a library function the host did
//     not register is a runtime error at call time), the `depth-limit` messages, `unknown-action-step`.
// 12. Data plans (`{steps: [...]}` built by the program) become typed `ActionPlan`s: known steps are
//     typed, others `ActionStep.unknown`; forged `custom_action` data steps are dropped (lang-core
//     ownSteps). Program-built `{__reactive: "assign", ...}` data is a binding, as in lang-core.
// 13. Renderer API additions: `OpenUIError.Code.sizeLimit`, `PropValue.isAbsent`/`toJSString()`, public
//     host-data initializers, `QueryNode.cacheKey` (lang-core buildCacheKey), public `nestingLimit`.
// 14. Object keys are Swift `String`s: two keys that differ only in unpaired surrogates (`"\uD800"`
//     vs `"\uD801"`) both become U+FFFD and collide (string values keep exact UTF-16).
// 15. Plans and bindings compare by identity in the language's `==`, as JavaScript objects do; Swift
//     `==` on `PropValue` is structural.
// 16. A `+` result longer than 16,777,216 code units ends the prop's evaluation as V8's RangeError does
//     past its own limit of 536,870,888 (`Evaluating prop … failed: Invalid string length`, the raw prop
//     kept): a doubling chain cannot allocate gigabytes on a phone.
// 17. Shared subtrees are walked once where a walk only collects; conversions, state defaults and the
//     evaluation of shared values and elements memoize shared parts (depth-aware). Output equals
//     lang-core's without its exponential work; expressions that build containers are not memoized.
// 18. `meta.unresolved` lists each name once (lang-core repeats a name per occurrence, which grows
//     exponentially on a shared chain; the verifier compares it as a set).
// 19. Union values (`anyOf`) are checked (lang-core passes any value): the first case that fits; in a
//     component prop, a number or boolean that fits none becomes its JavaScript text when a case is
//     `string` (never in a function's or action's arguments); any other misfit is `type-mismatch` and
//     invalid (not while streaming). A call's literal argument is checked when the call runs, a
//     runtime-error then, as react's function throws on it.
// 20. `mergeStatements` skips a patch statement left incomplete (an unclosed string or bracket);
//     lang-core merges it as written.
