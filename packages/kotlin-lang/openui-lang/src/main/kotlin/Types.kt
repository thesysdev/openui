package dev.openui.lang

/**
 * lang-core parser/types.ts: OpenUIError, a structured diagnostic with lang-core's humanized
 * message and hint ([EnrichErrors]). Structural equality; [toString] shows the code and message.
 */
public class OpenUIError(
    public val source: Source,
    public val code: Code,
    public val message: String,
    public val statementId: String? = null,
    public val component: String? = null,
    public val path: String? = null,
    public val toolName: String? = null,
    public val hint: String? = null,
    public val severity: Severity? = null,
) {
    /** lang-core OpenUIErrorCode, plus the native limits. */
    public enum class Code(public val wire: String) {
        MissingRequired("missing-required"), NullRequired("null-required"), UnknownComponent("unknown-component"),
        InlineReserved("inline-reserved"), ExcessArgs("excess-args"), TypeMismatch("type-mismatch"),
        UnknownFunction("unknown-function"), QueryCycle("query-cycle"), NoRoot("no-root"),
        RuntimeError("runtime-error"), RenderError("render-error"), ParseException("parse-exception"),
        ParseFailed("parse-failed"), ToolNotFound("tool-not-found"), ToolError("tool-error"), McpError("mcp-error"),
        DepthLimit("depth-limit"), SizeLimit("size-limit"),
    }

    /** lang-core OpenUIErrorSource. */
    public enum class Source(public val wire: String) { Parser("parser"), Runtime("runtime"), Query("query"), Mutation("mutation") }

    /** "warning" when the program still renders. */
    public enum class Severity(public val wire: String) { Warning("warning") }

    override fun toString(): String = "${code.wire}: $message"

    override fun equals(other: Any?): Boolean = other is OpenUIError && other.source == source && other.code == code &&
        other.message == message && other.statementId == statementId && other.component == component &&
        other.path == path && other.toolName == toolName && other.hint == hint && other.severity == severity

    override fun hashCode(): Int {
        var h = source.hashCode()
        h = h * 31 + code.hashCode()
        h = h * 31 + message.hashCode()
        h = h * 31 + (statementId?.hashCode() ?: 0)
        h = h * 31 + (component?.hashCode() ?: 0)
        h = h * 31 + (path?.hashCode() ?: 0)
        return h
    }

    public companion object {
        /** The diagnostic a renderer reports when it meets an [ActionStep.Unknown] step. */

        internal fun sizeLimit(statementId: String?, message: String = SIZE_LIMIT_MESSAGE): OpenUIError =
            OpenUIError(Source.Runtime, Code.SizeLimit, message, statementId)

        internal fun depthLimit(statementId: String?, component: String?): OpenUIError = OpenUIError(
            Source.Runtime, Code.DepthLimit, DEPTH_LIMIT_MESSAGE, statementId, component,
            hint = "Flatten the structure: nest fewer components, arrays or operators")
    }
}

/** A library operation failed with a structured error (invalid library JSON, a value past a limit). */
public class OpenUIException(public val error: OpenUIError) : Exception(error.toString())

/** lang-core ParseResult.meta. Structural equality. */
public class Meta(
    public val incomplete: Boolean,
    public val unresolved: List<String>,
    public val orphaned: List<String>,
    public val statementCount: Int,
    public val errors: List<OpenUIError>,
) {
    override fun equals(other: Any?): Boolean = other is Meta && other.incomplete == incomplete && other.unresolved == unresolved &&
        other.orphaned == orphaned && other.statementCount == statementCount && other.errors == errors

    override fun hashCode(): Int = (((if (incomplete) 1231 else 1237) * 31 + unresolved.hashCode()) * 31 + orphaned.hashCode()) * 31 + statementCount
}

/**
 * lang-core types.ts: ElementNode, one component invocation with named props. A static element
 * (`hasDynamicProps == false`) is returned unchanged by every evaluation, so renderers can skip it
 * by identity.
 */
public class ElementNode internal constructor(
    public val typeName: String,
    public val props: PropObject,
    public val statementId: String?,
    public val componentId: String?,
    public val partial: Boolean,
    public val hasDynamicProps: Boolean,
) : PropValue() {
    override val height: Int = props.height
    @Volatile private var hash = 0

    internal fun withStatementId(id: String): ElementNode =
        if (statementId == id) this else ElementNode(typeName, props, id, componentId, partial, hasDynamicProps)

    override fun equals(other: Any?): Boolean = this === other || (other is ElementNode && ValueEquality.equal(this, other))
    override fun hashCode(): Int {
        var h = hash
        if (h == 0) { h = ValueEquality.hash(this); hash = h }
        return h
    }
    override fun toString(): String = OrderedJson.encodeLenient(this)
}

/** lang-core types.ts: ActionPlan, the ordered steps a click runs. */
public class ActionPlan internal constructor(internal val stepArray: Array<ActionStep>) : PropValue() {
    public val steps: List<ActionStep> = ArrayView(stepArray)
    /** 1 + the tallest value a step carries (a context, custom params, an unknown step's data). */
    override val height: Int = 1 + stepArray.maxOfOrNull { s -> ActionPlan.payloadHeight(s) }.let { it ?: 0 }
    @Volatile private var hash = 0
    override fun equals(other: Any?): Boolean = this === other || (other is ActionPlan && ValueEquality.equal(this, other))
    override fun hashCode(): Int {
        var h = hash
        if (h == 0) { h = ValueEquality.hash(this); hash = h }
        return h
    }
    override fun toString(): String = OrderedJson.encodeLenient(this)

    internal companion object {
        val EMPTY: ActionPlan = ActionPlan(emptyArray())

        /** The value a step carries, if any (walked iteratively by equality and hashing). */
        fun payload(s: ActionStep): PropValue? = when (s) {
            is ActionStep.ContinueConversation -> s.context
            is ActionStep.Custom -> s.params
            is ActionStep.Unknown -> s.raw
            is ActionStep.Run, is ActionStep.OpenUrl, is ActionStep.SetState, is ActionStep.Reset -> null
        }

        fun payloadHeight(s: ActionStep): Int = payload(s)?.height ?: 0
    }
}

/** Whether a `@Run` target is a Query or a Mutation. */
public enum class RefType { Query, Mutation }

/** lang-core types.ts: ActionStep. Exhaustive; a step of unknown type is [Unknown]. Structural equality. */
public sealed class ActionStep {
    /** `@Run(ref)`: execute a Mutation or re-fetch a Query. */
    public class Run(public val statementId: String, public val refType: RefType) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is Run && other.statementId == statementId && other.refType == refType
        override fun hashCode(): Int = statementId.hashCode() * 31 + refType.hashCode()
    }

    /** `@ToAssistant(message, context?)`; `context` is null when absent. */
    public class ContinueConversation(public val message: String, public val context: PropValue?) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is ContinueConversation && other.message == message && other.context == context
        override fun hashCode(): Int = message.hashCode() * 31 + (context?.hashCode() ?: 0)
    }

    /** `@OpenUrl(url)`: the raw string; the renderer owns the scheme allowlist. */
    public class OpenUrl(public val url: String) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is OpenUrl && other.url == url
        override fun hashCode(): Int = url.hashCode()
    }

    /** `@Set($target, value)`: evaluate [valueAst] at click time with [ParseResult.evaluate] and write it. */
    public class SetState(public val target: String, public val valueAst: AstNode) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is SetState && other.target == target && other.valueAst === valueAst
        override fun hashCode(): Int = target.hashCode() * 31 + System.identityHashCode(valueAst)
    }

    /** `@Reset($a, $b, ...)`: restore each declared default. */
    public class Reset(public val targets: List<String>) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is Reset && other.targets == targets
        override fun hashCode(): Int = targets.hashCode()
    }

    /** A library action, delivered as `{type: name, params}`. */
    public class Custom(public val name: String, public val params: PropObject) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is Custom && other.name == name && other.params == params
        override fun hashCode(): Int = name.hashCode() * 31 + params.hashCode()
    }

    /** A program step object of a type the library does not know; running the plan skips it (react-lang). */
    public class Unknown(public val raw: PropValue) : ActionStep() {
        override fun equals(other: Any?): Boolean = other is Unknown && other.raw == raw
        override fun hashCode(): Int = raw.hashCode()
    }
}

/**
 * lang-core runtime/evaluator.ts: ReactiveAssign, a `$binding` prop. Apply a user edit with
 * [ParseResult.setValue] and write the result to [target].
 */
public class ReactiveAssign internal constructor(public val target: String, public val expr: AstNode) : PropValue() {
    override val height: Int get() = 1
    override fun equals(other: Any?): Boolean = other is ReactiveAssign && other.target == target && other.expr === expr
    override fun hashCode(): Int = target.hashCode()
    override fun toString(): String = "{\$binding: $target}"
}

/**
 * lang-core types.ts: ParamDef, a positional parameter. `defaultValue` is null when the schema has
 * no `default` (a `default: null` is [PropValue.NULL]).
 */
public class ParamDef(
    public val name: String,
    public val required: Boolean,
    public val defaultValue: PropValue?,
    public val schema: PropValue?,
)

/**
 * lang-core types.ts: QueryStatementInfo. No public constructor: it holds program AST. `complete` is
 * always true, as in lang-core 1.2 (parser.ts `complete: true`).
 */
public class QueryStatementInfo internal constructor(
    public val statementId: String,
    public val toolAst: AstNode?,
    public val argsAst: AstNode?,
    public val defaultsAst: AstNode?,
    public val refreshAst: AstNode?,
    public val deps: List<String>?,
    public val waitFor: List<String>?,
    public val complete: Boolean,
)

/** lang-core types.ts: MutationStatementInfo. No public constructor: it holds program AST. */
public class MutationStatementInfo internal constructor(
    public val statementId: String,
    public val toolAst: AstNode?,
    public val argsAst: AstNode?,
)

/**
 * lang-core parser/types.ts: ParseResult, an immutable snapshot of one parse or stream frame.
 * It is built on the first read of any member, on the first reader's thread (one lock per result;
 * the build calls no host code), and is safe to read from any thread afterwards. `root` and
 * `rootExpression` are internal: [hasRoot] says whether there is an entry, and [evaluateRoot]
 * evaluates it.
 */
public class ParseResult internal constructor(private val library: Library, build: () -> Program) {
    private val built: Program by lazy(LazyThreadSafetyMode.SYNCHRONIZED, build)

    internal val program: Program get() = built

    /** Whether the program has an entry that renders a component (lang-core `root` or `rootExpression`). */
    public val hasRoot: Boolean get() = built.root != null || built.rootExpression != null
    public val meta: Meta get() = built.meta
    /** `$name` declarations and their defaults, in declaration order. */
    public val stateDeclarations: PropObject get() = built.stateDeclarations
    public val queryStatements: List<QueryStatementInfo> get() = built.queryStatements
    public val mutationStatements: List<MutationStatementInfo> get() = built.mutationStatements

    /**
     * The budget the evaluations after the last [evaluateRoot] share (queries, mutations, presses,
     * bindings): a pass costs at most two budgets however many statements it evaluates. Before any
     * root evaluation each call has its own.
     */
    @Volatile private var passBudget: EvaluationBudget? = null

    /** lang-core runtime/evaluate-tree.ts: evaluateRoot. Static subtrees are returned as the same instances. */
    public fun evaluateRoot(ctx: EvaluationContext): ElementNode? {
        passBudget = EvaluationBudget()
        return EvaluateTree.evaluateRoot(built, EvalScratch(library, built, ctx, null, null, EvaluationBudget()))
    }

    /** lang-core runtime/evaluator.ts: evaluate, finalized. Errors go to the context's sink. */
    public fun evaluate(node: AstNode, ctx: EvaluationContext): PropValue = evaluateWith(node, ctx, null)

    private fun evaluateWith(node: AstNode, ctx: EvaluationContext, extra: PropObject?): PropValue {
        val s = EvalScratch(library, built, ctx, null, extra, passBudget ?: EvaluationBudget())
        return try {
            Evaluator.finalize(Evaluator.evaluate(node, false, s.root, 0, s), 0)
        } catch (e: SizeLimitExceeded) {
            if (s.reports(e)) ctx.reportError(OpenUIError.sizeLimit(null, e.message!!))
            PropValue.NULL
        } catch (e: QueryCycleError) {
            s.reportRaw(e.message!!)
            PropValue.NULL
        }
    }

    /**
     * lang-core runtime/state-field.ts: resolveStateField's setValue: the binding's expression with
     * `$value` = `value`. Write the result to [ReactiveAssign.target].
     */
    public fun setValue(binding: ReactiveAssign, value: PropValue, ctx: EvaluationContext): PropValue =
        // react-lang reads `$value` as `extraScope.$value ?? getState("$value")`, and nothing is stored under
        // "$value": a null written straight to the variable stores undefined (the key leaves the JSON state).
        if (value is PropValue.Null && (binding.expr as? AstNode.StateRef)?.name == "\$value") PropValue.UNDEFINED
        else evaluateWith(binding.expr, ctx, PropObject(arrayOf("\$value"), arrayOf(value), false))

    /** lang-core runtime/queryManager.ts: toQueryNode, a query evaluated with the current state and results. */
    public fun toQueryNode(query: QueryStatementInfo, ctx: EvaluationContext): QueryNode = QueryManager.toQueryNode(query, this, ctx)

    /** A mutation evaluated with the current state: its tool name and arguments (an empty object when none). */
    public fun toMutationNode(mutation: MutationStatementInfo, ctx: EvaluationContext): MutationNode = QueryManager.toMutationNode(mutation, this, ctx)
}
