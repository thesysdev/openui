// Native only (react-lang has no limits): the resource limits applied to untrusted model output.
// Exceeding a limit renders what fits and reports a `size-limit` or `depth-limit` error through onError.

/// Caps on one message, not configurable. The nesting budget is the parser's.
enum OpenUILimits {
    /// The one depth budget (the parser's `nestingLimit`), carried through every recursive walk.
    static let nestingLimit = langNestingLimit
    /// Message text beyond this many UTF-8 bytes is not parsed.
    static let messageBytes = 1_048_576
    /// Slot entries (components and array scalars) rendered per message, in total.
    static let nodes = 10_000
}
