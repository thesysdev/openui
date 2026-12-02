// Native only: the one depth budget (brief "Safety design" 1).
import Foundation

/// The nesting budget shared by every recursive walk: parsing (the freeze step), materializing,
/// evaluating, state defaults, schema validation and stored values. One counter is carried across
/// calls; no function has a cap of its own. Past the budget the result is a `depth-limit`
/// diagnostic and the deeper part is null. Every AST node and value the library builds is at most
/// this tall, so releasing a result never recurses deeper than the budget either.
public let nestingLimit = 128

extension OpenUIError {
    /// The structured limit diagnostic (native; lang-core has none and overflows the JS stack instead).
    static func depthLimit(_ source: Source, statementId: String?, component: String? = nil) -> OpenUIError {
        OpenUIError(source: source, code: .depthLimit,
                    message: "Nesting deeper than \(nestingLimit) levels; the deeper part is dropped",
                    statementId: statementId, component: component,
                    hint: "Split the deep part into separate statements or flatten it")
    }
}

/// The work one evaluating call may do (native; lang-core has no budget and freezes instead). One
/// step is one node visit (memo hits included), one `@Each` substitution visit, one prop value
/// visited, or one array item a built-in or a member read walks. Nested `@Each` or shared sub-trees
/// can multiply work far past the node cap before it applies; past this budget evaluation stops.
let maxEvaluationSteps = 1_000_000

/// The UTF-16 units of all strings one evaluating call builds (concatenation, `@ToAssistant` and
/// `@OpenUrl` text), counted when each is built. `maxStringUnits` bounds one string; this bounds
/// their total (doubling chains, the same long string built for many props).
let maxEvaluationStringUnits = 4_194_304

let workLimitMessage = "Evaluation exceeds the supported work (\(maxEvaluationSteps) steps); the rest is null"
let stringBudgetMessage =
    "Strings built during evaluation exceed the supported total (\(maxEvaluationStringUnits) UTF-16 units); the rest is null"

/// One budget of `maxEvaluationSteps` steps and `maxEvaluationStringUnits` string units. A render pass
/// has two: one for the root, and one that every other evaluation on that parse result (queries,
/// mutations, presses, bindings) shares until the next root evaluation (`ParseResult.passBudget`).
/// The state defaults of one parse share one. Past either limit every later charge fails too, so
/// the rest of the evaluation ends at once and what was built before stays; one error is reported
/// per budget. Used by one evaluation at a time (the runtime evaluates on the main actor).
final class EvaluationBudget: @unchecked Sendable {
    private var steps = 0
    private var stringUnits = 0
    /// The message of the limit passed, once one is.
    private(set) var exceeded: String?
    private var reported = false

    /// Charges `n` steps; false once the budget is spent.
    @inline(__always) func work(_ n: Int = 1) -> Bool {
        if exceeded != nil { return false }
        steps += n
        if steps > maxEvaluationSteps { exceeded = workLimitMessage; return false }
        return true
    }

    /// Charges a string of `units` UTF-16 units about to be built; false once the budget is spent.
    func built(_ units: Int) -> Bool {
        if exceeded != nil { return false }
        stringUnits += units
        if stringUnits > maxEvaluationStringUnits { exceeded = stringBudgetMessage; return false }
        return true
    }

    /// The message to report for this budget, the first time only.
    func takeReport() -> String? {
        guard let exceeded, !reported else { return nil }
        reported = true
        return exceeded
    }
}

/// The budget the evaluations after the last `evaluateRoot` share (held by a `ParseResult` and its copies).
final class PassBudget: @unchecked Sendable {
    private let lock = NSLock()
    private var budget: EvaluationBudget?
    /// A root evaluation starts a new pass.
    func reset() { lock.lock(); budget = EvaluationBudget(); lock.unlock() }
    /// The current pass's budget; before any root evaluation, a fresh one per call.
    var current: EvaluationBudget { lock.lock(); defer { lock.unlock() }; return budget ?? EvaluationBudget() }
}
