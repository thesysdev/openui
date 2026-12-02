// The parser seam: the only files that import OpenUILang are in Lang/. Everything else names the
// parser's types through these aliases, so a parser change touches this folder only.
import OpenUILang

// MARK: Public aliases (listed in README "Public types")

/// A value as the language sees it (lang-core's `unknown`): null, bool, number, string, array,
/// object, element, action or binding. Build host data with `.string`, `.number`, `.bool`, `.null`,
/// `.array([...])`, `.object([...])` or `OpenUIValue(jsonObject:)`; see ValueBridge.swift.
public typealias OpenUIValue = PropValue
/// lang-core `OpenUIError`: source, code, humanized message, statementId, component, path,
/// toolName, hint, severity.
public typealias OpenUIError = OpenUILang.OpenUIError
/// An evaluated component call (lang-core `ElementNode`).
public typealias OpenUIElement = ElementNode
/// An action plan (lang-core `ActionPlan`): the steps a press runs.
public typealias OpenUIActionPlanValue = ActionPlan
/// A library function's host implementation (react-lang `defineFunction(...).fn`).
public typealias OpenUIFunctionImplementation = LibraryFunction

// MARK: Internal aliases for the runtime

typealias LangLibrary = Library
typealias LangParseResult = ParseResult
typealias LangStream = StreamParser
typealias LangStore = Store
typealias LangText = OpenUILang.LangText
typealias LangObject = PropObject
typealias LangContext = EvaluationContext
typealias LangStep = ActionStep
typealias LangBinding = ReactiveAssign
typealias LangQueryNode = QueryNode
typealias LangQueryInfo = QueryStatementInfo
typealias LangMutationResult = MutationResult

extension ActionPlan {
    /// A plan with no steps (a preview's `OpenUIActionPlan`).
    static let noSteps = ActionPlan(steps: [])
}

/// The parser's one depth budget (lang-core has none; the native parser's `nestingLimit`).
let langNestingLimit = nestingLimit

/// lang-core `validate(value, parseStructuredRules(rules))`: the first failing rule's message.
func langValidate(_ value: OpenUIValue, rules: OpenUIValue) -> String? {
    validate(value, parseStructuredRules(rules))
}

/// Whether `rules` holds at least one active rule (`parseStructuredRules(rules).length > 0`).
func langHasRules(_ rules: OpenUIValue) -> Bool {
    !parseStructuredRules(rules).isEmpty
}

/// The parser's own error for a step no host can run.
func langUnknownStepError(_ step: OpenUIValue, statementId: String?) -> OpenUIError {
    OpenUIError.unknownActionStep(step, statementId: statementId)
}
