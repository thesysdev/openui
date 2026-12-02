// Native only: the one depth budget (brief "Safety design" 1).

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
