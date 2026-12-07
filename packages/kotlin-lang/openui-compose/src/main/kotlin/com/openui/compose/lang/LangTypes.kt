// The one seam to the OpenUI Lang parser's runtime types (package com.openui.lang). The value model
// apps read and build (OpenUIValue, OpenUIObject, OpenUIArray, OpenUIElement, OpenUIError, ...) is
// imported from com.openui.lang under its one name; the parser types only the runtime uses go
// through these internal aliases.
package com.openui.compose

import com.openui.lang.ActionStep
import com.openui.lang.AstNode
import com.openui.lang.EvaluationContext
import com.openui.lang.Library
import com.openui.lang.MutationResult

import com.openui.lang.ParseResult
import com.openui.lang.OpenUIValue
import com.openui.lang.QueryNode
import com.openui.lang.QueryStatementInfo
import com.openui.lang.ReactiveAssign
import com.openui.lang.RefType
import com.openui.lang.Store
import com.openui.lang.StreamParser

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
internal typealias ValueStr = OpenUIValue.Str
internal typealias ValueNum = OpenUIValue.Num
internal typealias ValueBool = OpenUIValue.Bool
internal typealias ErrorCode = com.openui.lang.OpenUIErrorCode
internal typealias ErrorSource = com.openui.lang.OpenUIErrorSource
internal typealias ErrorSeverity = com.openui.lang.OpenUIErrorSeverity

/** The parser's one nesting budget (lang Depth.kt), re-exported as [OpenUILimits.NESTING_LIMIT]. */
internal const val LANG_NESTING_LIMIT: Int = com.openui.lang.NESTING_LIMIT
