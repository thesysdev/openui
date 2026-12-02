// lang-core runtime/state-field.ts: resolveStateField(...).setValue.

extension ParseResult {
    /// lang-core state-field.ts `resolveStateField(...).setValue`: the value a user edit writes through
    /// a `$binding` prop: the binding's expression evaluated with `$value` = `value`. The host writes
    /// the result to `binding.target` in its store (`Store.set`).
    public func setValue(_ binding: ReactiveAssign, to value: PropValue, _ ctx: EvaluationContext) -> PropValue {
        // react-lang reads `$value` as `extraScope.$value ?? getState("$value")`, and nothing is stored under
        // "$value": a null written straight to the variable stores undefined (the key leaves the JSON state).
        if value.isNullish, case .stateRef("$value") = binding.expr.kind { return .undefined }
        let ev = Evaluator(self, ctx)
        ev.report = { message in ctx.reportError(OpenUIError(source: .runtime, code: .runtimeError, message: message)) }
        ev.extraScope = ["$value": value]
        let v = ev.evaluate(binding.expr, depth: 0)
        if let message = ev.aborted { ev.report?(message); return .null }
        return v
    }
}
