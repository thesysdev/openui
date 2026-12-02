// The one seam to the OpenUI Lang parser (package dev.openui.lang). Only the
// files in lang/ name that package; everything else in the library uses these aliases, so apps
// never import or name it either.
package dev.openui.compose

import dev.openui.lang.ActionPlan
import dev.openui.lang.ActionStep
import dev.openui.lang.AstNode
import dev.openui.lang.ElementNode
import dev.openui.lang.EvaluationContext
import dev.openui.lang.Library
import dev.openui.lang.LibraryFunction
import dev.openui.lang.MutationResult

import dev.openui.lang.ParseResult
import dev.openui.lang.PropArray
import dev.openui.lang.PropObject
import dev.openui.lang.PropValue
import dev.openui.lang.QueryNode
import dev.openui.lang.QueryStatementInfo
import dev.openui.lang.ReactiveAssign
import dev.openui.lang.RefType
import dev.openui.lang.Store
import dev.openui.lang.StreamParser

// ---- Public: the value model apps read and build (lang-core: plain JS values). ----

/** Any OpenUI value: null, boolean, number, string, array, object, element or action plan (lang-core `unknown`). */
public typealias OpenUIValue = PropValue

/** An ordered object value (JavaScript key order; `__proto__` is an ordinary key). */
public typealias OpenUIObject = PropObject

/** An array value. */
public typealias OpenUIArray = PropArray

/** A structured diagnostic (lang-core parser/types.ts OpenUIError): code, message, hint, statementId, ... */
public typealias OpenUIError = dev.openui.lang.OpenUIError

/** Where an [OpenUIError] came from (lang-core OpenUIErrorSource): `errors.filter { it.source == OpenUIErrorSource.Query }`. */
public typealias OpenUIErrorSource = dev.openui.lang.OpenUIError.Source

/** What an [OpenUIError] is (lang-core OpenUIErrorCode, plus the native limits); [OpenUIErrorCode.wire] is lang-core's string. */
public typealias OpenUIErrorCode = dev.openui.lang.OpenUIError.Code

/** An [OpenUIError]'s severity: [OpenUIErrorSeverity.Warning] when the program still renders, else null. */
public typealias OpenUIErrorSeverity = dev.openui.lang.OpenUIError.Severity

/** Thrown by [OpenUIValue.fromJson] and [OpenUIValue.toJson] on invalid or too large input; `error` says why. */
public typealias OpenUIException = dev.openui.lang.OpenUIException

/** One evaluated component invocation (lang-core ElementNode). */
public typealias OpenUIElement = ElementNode

/**
 * The action plan the model wrote, as a value (lang-core ActionPlan): the steps of `Action([...])`.
 * Not to be confused with [OpenUIActionPlan], the callable handle a typed component takes, or
 * [OpenUIActionDefinition], a custom action your library declares.
 */
public typealias OpenUIActionPlanValue = ActionPlan

/** A host implementation of a library function `@Name(...)` (lang-core DefinedFunction.fn). */
public typealias OpenUIFunctionImpl = LibraryFunction

// ---- Internal: the parser types the runtime uses. ----

internal typealias LangLibrary = Library
internal typealias LangParseResult = ParseResult
internal typealias LangStreamParser = StreamParser
internal typealias LangStore = Store
internal typealias LangContext = EvaluationContext
internal typealias LangStep = ActionStep
internal typealias StepRun = ActionStep.Run
internal typealias StepContinue = ActionStep.ContinueConversation
internal typealias StepOpenUrl = ActionStep.OpenUrl
internal typealias StepSet = ActionStep.SetState
internal typealias StepReset = ActionStep.Reset
internal typealias StepCustom = ActionStep.Custom
internal typealias StepUnknown = ActionStep.Unknown
internal typealias LangRefType = RefType
internal typealias LangBinding = ReactiveAssign
internal typealias LangAst = AstNode
internal typealias LangQueryNode = QueryNode
internal typealias LangQueryStatement = QueryStatementInfo
internal typealias LangMutationResult = MutationResult
internal typealias LangMutationStatus = MutationResult.Status
internal typealias ValueStr = PropValue.Str
internal typealias ValueNum = PropValue.Num
internal typealias ValueBool = PropValue.Bool
internal typealias ErrorCode = dev.openui.lang.OpenUIError.Code
internal typealias ErrorSource = dev.openui.lang.OpenUIError.Source
internal typealias ErrorSeverity = dev.openui.lang.OpenUIError.Severity

/** The parser's one nesting budget (lang Depth.kt), re-exported as [OpenUILimits.NESTING_LIMIT]. */
internal const val LANG_NESTING_LIMIT: Int = dev.openui.lang.NESTING_LIMIT
