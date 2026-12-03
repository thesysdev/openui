// The parser calls the runtime makes, in one place (lang Library.kt, ParserStream.kt, Types.kt,
// Store.kt, Evaluator.kt, RuleValidation.kt). Thin by design: no logic of its own.
package com.openui.compose

import com.openui.lang.EvaluationContext
import com.openui.lang.MutationResult
import com.openui.lang.PropObject
import com.openui.lang.PropValue
import com.openui.lang.Store
import com.openui.lang.parseStructuredRules
import com.openui.lang.validateRules

internal fun newStore(): LangStore = Store()

/** lang-core EvaluationContext: state, fetched query results, mutation statuses, the error sink, the registered queries. */
internal fun newContext(
    state: OpenUIObject,
    queryResults: Map<String, OpenUIValue>,
    mutationResults: Map<String, LangMutationResult>,
    registeredQueries: Set<String>?,
    report: (OpenUIError) -> Unit,
): LangContext = EvaluationContext(state, queryResults, mutationResults, report, registeredQueries)

internal fun mutationResult(status: LangMutationStatus, data: OpenUIValue = PropValue.NULL, error: OpenUIValue = PropValue.NULL): LangMutationResult =
    MutationResult(status, data, error)

internal val MUTATION_IDLE: LangMutationResult = MutationResult(MutationResult.Status.Idle)

/** lang-core validation.ts: validate(value, parseStructuredRules(rules)); null when it passes. */
internal fun validateFieldRules(value: OpenUIValue, rules: OpenUIValue): String? = validateRules(value, parseStructuredRules(rules))

/** Whether [rules] turns any rule on (react-lang: parseStructuredRules(rules).length > 0). */
internal fun hasActiveRules(rules: OpenUIValue): Boolean = parseStructuredRules(rules).isNotEmpty()

internal fun objectValue(entries: List<Pair<String, OpenUIValue>>): OpenUIObject = PropObject(entries)

internal val EMPTY_OBJECT: OpenUIObject get() = PropObject.EMPTY
