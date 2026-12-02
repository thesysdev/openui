package dev.openui.lang

/**
 * lang-core runtime/queryManager.ts: QueryNode, a query evaluated with the current state. `cacheKey`
 * is lang-core's buildCacheKey. Structural equality. The async query scheduling stays in the renderer.
 */
public class QueryNode(
    public val statementId: String,
    public val toolName: String,
    public val args: PropValue,
    public val defaults: PropValue,
    public val deps: PropObject?,
    public val refreshInterval: Double?,
    public val complete: Boolean,
    public val waitFor: List<String>?,
) {
    /** lang-core queryManager.ts: buildCacheKey. Throws [OpenUIException] (`size-limit`) past [MAX_STRING_LENGTH]. */
    public val cacheKey: String by lazy(LazyThreadSafetyMode.PUBLICATION) { QueryManager.buildCacheKey(toolName, args, deps) }

    override fun equals(other: Any?): Boolean = other is QueryNode && other.statementId == statementId && other.toolName == toolName &&
        other.args == args && other.defaults == defaults && other.deps == deps && other.refreshInterval == refreshInterval &&
        other.complete == complete && other.waitFor == waitFor

    override fun hashCode(): Int = (statementId.hashCode() * 31 + toolName.hashCode()) * 31 + args.hashCode()
}

/** lang-core queryManager.ts: MutationNode, plus the arguments evaluated with the current state. */
public class MutationNode(public val statementId: String, public val toolName: String, public val args: PropValue) {
    override fun equals(other: Any?): Boolean = other is MutationNode && other.statementId == statementId && other.toolName == toolName && other.args == args
    override fun hashCode(): Int = statementId.hashCode() * 31 + toolName.hashCode()
}

/** lang-core queryManager.ts: MutationResult. A program reads it as `{status, data, error}`. Structural equality. */
public class MutationResult(public val status: Status, public val data: PropValue = PropValue.NULL, public val error: PropValue = PropValue.NULL) {
    public enum class Status(public val wire: String) { Idle("idle"), Loading("loading"), Success("success"), Error("error") }

    internal fun toValue(): PropObject = PropObject(arrayOf("status", "data", "error"), arrayOf(PropValue.Str(status.wire), data, error), true)

    override fun equals(other: Any?): Boolean = other is MutationResult && other.status == status && other.data == data && other.error == error
    override fun hashCode(): Int = (status.hashCode() * 31 + data.hashCode()) * 31 + error.hashCode()

    internal companion object {
        val IDLE: MutationResult = MutationResult(Status.Idle)
    }
}

/** lang-core runtime/queryManager.ts: the declaration parts (stableStringify, buildCacheKey, toQueryNode). */
internal object QueryManager {
    /** lang-core queryManager.ts: stableStringify (iterative; markers for undefined, NaN and infinities). */
    fun stableStringify(v: PropValue): String {
        val sb = StringBuilder()
        OrderedJson.write(v, sb, true)
        return sb.toString()
    }

    fun buildCacheKey(toolName: String, args: PropValue, deps: PropObject?): String = try {
        val depsKey = if (deps != null) "::" + stableStringify(deps) else ""
        concatBounded(concatBounded(toolName + "::", stableStringify(args)), depsKey)
    } catch (e: SizeLimitExceeded) {
        throw OpenUIException(OpenUIError.sizeLimit(null))
    }

    /** The evaluated tool argument as a name (`String(tool)`; none is ""). */
    private fun toolName(tool: PropValue?): String = when (tool) {
        null -> ""
        is PropValue.Str -> tool.value
        is PropValue.Null, is PropValue.Bool, is PropValue.Num, is PropArray, is PropObject, is ElementNode, is ActionPlan, is ReactiveAssign -> tool.toJsString()
    }

    fun toQueryNode(q: QueryStatementInfo, result: ParseResult, ctx: EvaluationContext): QueryNode {
        val tool = q.toolAst?.let { result.evaluate(it, ctx) }
        val toolName = toolName(tool)
        val deps = ObjectBuilder(4)
        for (ref in q.deps ?: emptyList()) {
            val v = ctx.state[ref]
            deps.set(ref, if (v == null || v is PropValue.Null) PropValue.NULL else v)
        }
        return QueryNode(q.statementId, toolName,
            q.argsAst?.let { result.evaluate(it, ctx) } ?: PropValue.NULL,
            q.defaultsAst?.let { result.evaluate(it, ctx) } ?: PropValue.NULL,
            if (deps.size > 0) deps.build(false) else null,
            q.refreshAst?.let { result.evaluate(it, ctx).numberOrNull() },
            q.complete, q.waitFor)
    }

    fun toMutationNode(m: MutationStatementInfo, result: ParseResult, ctx: EvaluationContext): MutationNode {
        val tool = m.toolAst?.let { result.evaluate(it, ctx) }
        val toolName = toolName(tool)
        return MutationNode(m.statementId, toolName, m.argsAst?.let { result.evaluate(it, ctx) } ?: PropObject.EMPTY)
    }
}
