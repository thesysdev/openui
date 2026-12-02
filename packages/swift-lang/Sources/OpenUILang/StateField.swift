// lang-core runtime/state-field.ts: resolveStateField(...).setValue; and runtime/evaluator.ts
// stripReactiveAssign.

extension ParseResult {
    /// lang-core state-field.ts `resolveStateField(...).setValue`: the value a user edit writes through
    /// a `$binding` prop: the binding's expression evaluated with `$value` = `value`. The host writes
    /// the result to `binding.target` in its store (`Store.set`).
    public func setValue(_ binding: ReactiveAssign, to value: PropValue, _ ctx: EvaluationContext) -> PropValue {
        let ev = Evaluator(self, ctx)
        ev.report = { message in ctx.reportError(OpenUIError(source: .runtime, code: .runtimeError, message: message)) }
        ev.extraScope = ["$value": value]
        let v = ev.evaluate(binding.expr, depth: 0)
        if let message = ev.aborted { ev.report?(message); return .null }
        return v
    }

    /// lang-core evaluator.ts `stripReactiveAssign`: a binding read where no binding is expected is
    /// its target's current value (null when unset); any other value is returned as is.
    public func stripReactiveAssign(_ v: PropValue, _ ctx: EvaluationContext) -> PropValue {
        guard case .binding(let b) = v.storage else { return v }
        guard let x = ctx.state.get(b.target), !x.isNullish else { return .null }
        return x
    }
}
