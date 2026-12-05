// Native only (react-lang has no limits): the resource limits applied to untrusted model output.
// Exceeding a limit renders what fits and reports a `size-limit` or `depth-limit` error through onError.

/// Caps on one message, not configurable. The nesting budget is the parser's.
enum OpenUILimits {
    /// The one depth budget (the parser's `nestingLimit`), carried through every recursive walk.
    static let nestingLimit = langNestingLimit
    /// Message text beyond this many UTF-8 bytes is not parsed.
    static let messageBytes = 1_048_576
    /// Drawn entries (components, and scalars drawn as children) per message, in total. Plain data
    /// a view reads itself does not count (it is charged to `walkSteps`).
    static let nodes = 10_000
    /// Values the tree walks visit per message to find components (data included). A statement
    /// used twice is one shared value, so a few lines can stand for exponentially many values;
    /// every walk of a value is charged here or bounded by `nodes`.
    static let walkSteps = 200_000
}
