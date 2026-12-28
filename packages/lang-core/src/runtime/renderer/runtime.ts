/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIState.ts and Renderer.tsx.
 *
 * One runtime per message. It owns every gate (blocked, bundle, streaming) and every lifetime
 * (store, query manager, error list). Views call it; they never branch on its state.
 * `__tests__/headless.ts` is the reference driver.
 */
import { createStreamingParser, type StreamParser } from "../../parser/parser";
import type { OpenUIError, ParseResult } from "../../parser/types";
import { createStreamPublisher } from "../devtools";
import { evaluateRoot, type EvalContext } from "../evaluate-tree";
import { evaluate, type EvaluationContext } from "../evaluator";
import { createQueryManager, type QueryManager, type QuerySnapshot } from "../queryManager";
import { createStore } from "../store";
import { createTriggerAction } from "./actions";
import { createErrorReporter } from "./errors";
import { libraryFunctions } from "./functions";
import { slot, step } from "./memo";
import { parseResponseBundle, type ResponseBundle } from "./response";
import {
  createApplyDefault,
  createFieldAccess,
  createStoreLifecycle,
  unwrapFieldValue,
} from "./state";
import { createToolProvider } from "./tools";
import type {
  RendererCallbacks,
  RendererOptions,
  RendererRuntime,
  RendererTree,
  RendererView,
} from "./types";

/** The response's parse: the result, and the parser failure when it crashed. */
function parse(
  parser: StreamParser,
  bundle: ResponseBundle,
  isStreaming: boolean,
): { result: ParseResult | null; parseError: OpenUIError | null } {
  let parseError: OpenUIError | null = bundle.error
    ? { source: "parser", code: "parse-failed", message: bundle.error }
    : null;
  if (!bundle.program) return { result: null, parseError };
  try {
    return { result: parser.set(bundle.program, !isStreaming), parseError };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    parseError = {
      source: "parser",
      code: "parse-exception",
      message: `Parser crashed: ${msg}`,
      hint: "The response may contain syntax the parser cannot handle",
    };
    return { result: null, parseError };
  }
}

const queryErrorsOf = (snapshot: QuerySnapshot) =>
  snapshot.__openui_errors.filter((error) => error.source === "query");

/** The evaluated root, with what the error report reads. */
interface Evaluated {
  root: RendererTree["root"];
  /** The parse result with its root evaluated. */
  result: ParseResult | null;
  /** Errors from the last prop evaluation. */
  runtimeErrors: OpenUIError[];
}

/** One render's inputs and derived parts: what commit and the error report read. */
interface Frame {
  view: RendererView;
  /** The program: the response without protocol markers. */
  program: string;
  result: ParseResult | null;
  parseError: OpenUIError | null;
  /** The `isStreaming` input as given; `view.isStreaming` also covers an incomplete bundle. */
  inputStreaming: boolean;
  bundleBlocked: boolean;
  scriptDeps: (toolName: string) => Record<string, unknown> | undefined;
  initialState: Record<string, unknown> | undefined;
  /**
   * What this render evaluated and the query snapshot it read. The commit reports these, as
   * react-lang's effects report what its render saw: a change the commit makes reaches onError
   * at the next render.
   */
  evaluated: Evaluated;
  querySnapshot: QuerySnapshot;
}

/** A frame before its evaluation. */
type FrameInputs = Omit<Frame, "evaluated" | "querySnapshot">;

export function createRendererRuntime(options: RendererOptions): RendererRuntime {
  const { library } = options;
  const callbacks = (): RendererCallbacks => options.callbacks?.() ?? {};
  const onStateUpdate = () => callbacks().onStateUpdate;

  // Fixed for the runtime's life, as the library is.
  const schema = library.toJSONSchema();
  const parser = createStreamingParser(schema, library.root);
  const functions = libraryFunctions(schema, library.functions);
  const store = createStore();
  const fields = createFieldAccess(store, onStateUpdate);
  // One stable adapter that reads the current provider on every call: a new provider object
  // keeps the query manager and its results.
  const toolProvider = createToolProvider(() => options.toolProvider?.());

  const lifecycle = createStoreLifecycle();
  const reporter = createErrorReporter();
  const stream = createStreamPublisher();
  // `settled` is the last completed Cloud script revision (kept while an edit streams its base
  // and patches).
  let settled = { revision: null as string | null, names: new Set<string>() };
  let runtimeErrors: OpenUIError[] = [];
  let last: Frame | null = null;
  // The latest render's output pair, and the one the last commit acted on.
  type Out = { view: RendererView; tree: RendererTree };
  let lastOut: Out | null = null;
  let committedOut: Out | null = null;

  const memo = {
    bundle: slot<ResponseBundle>(),
    parsed: slot<ReturnType<typeof parse>>(),
    queryManager: slot<QueryManager>(),
    context: slot<EvaluationContext>(),
    scriptDeps: slot<Frame["scriptDeps"]>(),
    trigger: slot<RendererView["triggerAction"]>(),
    applyDefault: slot<RendererView["applyDefault"]>(),
    view: slot<RendererView>(),
    evaluated: slot<Evaluated>(),
    queryErrors: slot<OpenUIError[]>(),
    tree: slot<RendererTree>(),
    out: slot<{ view: RendererView; tree: RendererTree }>(),
  };

  /** Unmemoized prop evaluation. */
  function evaluateTree(frame: FrameInputs): Evaluated {
    const { result } = frame;
    if (!result?.root && !result?.rootExpression) {
      return { root: result?.root ?? null, result, runtimeErrors };
    }
    // Fresh errors array each pass — avoids mutating memoized context
    const errors: OpenUIError[] = [];
    const evalCtx: EvalContext = { ctx: frame.view.evaluationContext, library, store, errors };
    try {
      const evaluatedRoot = evaluateRoot(result, evalCtx);
      runtimeErrors = errors;
      return { root: evaluatedRoot, result: { ...result, root: evaluatedRoot }, runtimeErrors };
    } catch (e) {
      // Safety net — per-prop catch in evaluateElementProps handles most cases
      const msg = e instanceof Error ? e.message : String(e);
      errors.push({
        source: "runtime",
        code: "runtime-error",
        message: `Prop evaluation failed: ${msg}`,
      });
      runtimeErrors = errors;
      return { root: result.root, result, runtimeErrors };
    }
  }

  // The store and query snapshots the last evaluation read, compared again at mount.
  let evaluatedSnapshots: { store: unknown; queries: unknown } | null = null;

  function evaluateFrame(frame: FrameInputs): {
    evaluated: Evaluated;
    tree: RendererTree;
    snapshot: QuerySnapshot;
  } {
    const { queryManager, evaluationContext } = frame.view;
    const snapshot = queryManager.getSnapshot();
    evaluatedSnapshots = { store: store.getSnapshot(), queries: snapshot };
    const evaluated = memo.evaluated(
      [frame.result, evaluationContext, store.getSnapshot(), snapshot],
      () => evaluateTree(frame),
    );
    const hasQueries = (frame.result?.queryStatements.length ?? 0) > 0;
    const isQueryLoading =
      snapshot.__openui_loading.length > 0 ||
      (frame.inputStreaming && frame.bundleBlocked && hasQueries);
    const queryErrors = memo.queryErrors([snapshot], () => queryErrorsOf(snapshot));
    const tree = memo.tree([evaluated, isQueryLoading, queryErrors, hasQueries], () => ({
      root: evaluated.root,
      isQueryLoading,
      queryErrors,
      hasQueries,
    }));
    return { evaluated, tree, snapshot };
  }

  // ─── render: one memo slot per part (react-lang 1.2's dependency lists) ───

  function render(response: string | null, isStreaming: boolean) {
    const bundle = memo.bundle([response, isStreaming], () =>
      parseResponseBundle(response, isStreaming),
    );
    const blocked = isStreaming || !bundle.complete || !!bundle.error;
    // Bare DSL keeps its existing manager, cached results and imperative actions while streaming.
    const bundleBlocked = bundle.isBundle && blocked;
    if (!blocked) {
      settled = {
        revision: "scriptRevision" in bundle ? (bundle.scriptRevision ?? null) : null,
        names: bundle.scripts,
      };
    }
    const scripts = settled;
    const parsed = memo.parsed([bundle.program, bundle.error, isStreaming], () =>
      parse(parser, bundle, isStreaming),
    );
    // Switching to or from no provider builds a new manager, as react-lang does.
    const provider = options.toolProvider?.() != null ? toolProvider : null;
    const queryManager = memo.queryManager([provider], () => createQueryManager(provider));
    const evaluationContext = memo.context([queryManager], (): EvaluationContext => ({
      getState: (name: string) => unwrapFieldValue(store.get(name)),
      resolveRef: (name: string) => {
        const mutResult = queryManager.getMutationResult(name);
        if (mutResult) return mutResult;
        return queryManager.getResult(name);
      },
      functions,
      actions: schema.actions,
    }));
    // A query calling a Cloud script refetches when the settled scripts change.
    const scriptDeps = memo.scriptDeps([scripts.revision, scripts.names], () => {
      const { revision, names } = scripts;
      return (toolName: string) =>
        names.has(toolName) ? { __openuiScriptRevision: revision } : undefined;
    });
    const triggerAction = memo.trigger([bundleBlocked, queryManager, evaluationContext], () =>
      createTriggerAction({
        bundleBlocked,
        queryManager,
        evaluationContext,
        store,
        actions: schema.actions,
        getFormPayload: fields.getFormPayload,
        onAction: () => callbacks().onAction,
        getParseResult: () => last?.result ?? null,
      }),
    );
    const applyDefault = memo.applyDefault([blocked], () =>
      createApplyDefault(blocked, fields.setFieldValue),
    );
    const view: RendererView = {
      isStreaming: blocked,
      store,
      queryManager,
      evaluationContext,
      triggerAction,
      getFieldValue: fields.getFieldValue,
      setFieldValue: fields.setFieldValue,
      applyDefault,
    };
    const inputs: FrameInputs = {
      view: memo.view(Object.values(view), () => view),
      program: bundle.program,
      result: parsed.result,
      parseError: parsed.parseError,
      inputStreaming: isStreaming,
      bundleBlocked,
      scriptDeps,
      initialState: options.initialState?.(),
    };
    const { evaluated, tree, snapshot } = evaluateFrame(inputs);
    const frame: Frame = { ...inputs, evaluated, querySnapshot: snapshot };
    last = frame;
    // A new pair whenever anything commit reads changed, so the port commits again.
    lastOut = memo.out([tree, ...Object.values(frame)], () => ({ view: frame.view, tree }));
    return lastOut;
  }

  // ─── Lifecycle: keyed commit steps ───

  let mounted = false;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  let attached: { queryManager: QueryManager; release: () => void } | null = null;
  let releaseStore: (() => void) | null = null;
  let stopListening: (() => void) | null = null;
  const steps = {
    initState: step(),
    syncQueries: step(),
    syncMutations: step(),
    errors: step(),
    parseResult: step(),
  };

  function reconcileQueries(queryManager: QueryManager) {
    if (attached?.queryManager === queryManager) return;
    attached?.release();
    queryManager.activate();
    const unsubscribe = queryManager.subscribe(notify);
    attached = {
      queryManager,
      release: () => {
        unsubscribe();
        queryManager.dispose();
      },
    };
  }

  const deliverParseResult = (frame: Frame) => callbacks().onParseResult?.(frame.result);

  function commit(): void {
    const frame = last;
    if (!mounted || !frame) return;
    try {
      commitFrame(frame);
    } finally {
      // After the first commit's initialization, as react-lang's listener effect runs after its
      // initialization effect: restored state and declared defaults fire no onStateUpdate,
      // whether mount ran before or after the first render. Attached even when a callback threw.
      if (mounted && !stopListening) stopListening = lifecycle.listen(store, onStateUpdate);
    }
  }

  function commitFrame(frame: Frame): void {
    const { view, result } = frame;
    reconcileQueries(view.queryManager);
    steps.initState([result?.stateDeclarations, frame.initialState], () =>
      lifecycle.initialize(store, result?.stateDeclarations, frame.initialState),
    );
    steps.syncQueries(
      [
        view.isStreaming,
        result?.queryStatements,
        view.queryManager,
        view.evaluationContext,
        frame.scriptDeps,
        store.getSnapshot(),
      ],
      () => {
        // Keep the existing query lifecycle until streaming finishes and the bundle is ready.
        if (view.isStreaming) return;
        // Always call: an empty list clears removed queries and their errors. The context reads
        // the store and query results live: the manager evaluates a query again after a fetch it
        // waits on.
        view.queryManager.evaluateStatements(
          result?.queryStatements ?? [],
          view.evaluationContext,
          {
            extraDeps: frame.scriptDeps,
          },
        );
      },
    );
    steps.syncMutations(
      [view.isStreaming, result?.mutationStatements, view.evaluationContext, view.queryManager],
      () => {
        if (view.isStreaming) return;
        const nodes = (result?.mutationStatements ?? []).map((mn) => ({
          statementId: mn.statementId,
          toolName: mn.toolAST ? (evaluate(mn.toolAST, view.evaluationContext) as string) : "",
        }));
        // Always call — empty array clears removed mutations and their errors
        view.queryManager.registerMutations(nodes);
      },
    );
    committed = frame;
    committedOut = lastOut;
    steps.errors(
      [frame.inputStreaming, frame.program, result, frame.evaluated.result, frame.querySnapshot],
      () => reportFor(frame),
    );
    // A re-report skipped for a render not yet committed: this commit delivers it.
    if (reportSkipped) {
      reportSkipped = false;
      reportFor(frame);
    }
    steps.parseResult([result], () => deliverParseResult(frame));
    publishStream(frame);
  }

  /** The stream lifecycle on the observability bus; repeats are no-ops. */
  function publishStream(frame: Frame): void {
    if (options.publishObservability?.() === false) return;
    stream.update({
      response: frame.program,
      isStreaming: frame.inputStreaming,
      result: frame.result,
      errors: reporter.current(),
      __libraryId: library.__libraryId,
    });
  }

  /** A query the render read before it was registered (its reference read null) is registered now. */
  function registeredSinceRender(frame: Frame): boolean {
    const read = frame.querySnapshot;
    const now = frame.view.queryManager.getSnapshot();
    if (now === read) return false;
    return (frame.result?.queryStatements ?? []).some(
      ({ statementId }) => !(statementId in read) && statementId in now,
    );
  }

  /** The commit's error report for `frame`, also re-run when render errors change. */
  function reportFor(frame: Frame): void {
    reporter.report(
      {
        response: frame.program,
        isStreaming: frame.inputStreaming,
        result: frame.result,
        library,
        parseError: frame.parseError,
        runtimeErrors: frame.evaluated.runtimeErrors,
        queryErrors: frame.querySnapshot.__openui_errors,
        settled: !registeredSinceRender(frame),
      },
      callbacks().onError,
    );
  }

  // A boundary reports or clears its render error after the commit's errors step has run.
  // Re-run the report against the last committed frame, once per microtask, so onError sees the
  // change with no other input change. When the latest render is not committed yet (a port that
  // commits later, as Vue on nextTick), the committed frame is stale: its errors plus the new
  // render error never existed together. The pending commit reports instead.
  let committed: Frame | null = null;
  let reportQueued = false;
  let reportSkipped = false;
  function renderErrorsChanged(): void {
    if (!mounted || reportQueued) return;
    reportQueued = true;
    queueMicrotask(() => {
      reportQueued = false;
      if (!mounted || !committed) return;
      if (lastOut !== committedOut) reportSkipped = true;
      else {
        reportFor(committed);
        publishStream(committed);
      }
    });
  }

  function mount(): void {
    if (mounted) return;
    mounted = true;
    releaseStore = store.subscribe(notify);
    // A write made between the last render and this subscription (a child's default value)
    // notified nobody: notify so the port renders again (as useSyncExternalStore does).
    if (
      last &&
      evaluatedSnapshots &&
      (evaluatedSnapshots.store !== store.getSnapshot() ||
        evaluatedSnapshots.queries !== last.view.queryManager.getSnapshot())
    ) {
      notify();
    }
    // Attaches the onStateUpdate listener once a rendered frame is committed.
    commit();
  }

  function unmount(): void {
    if (!mounted) return;
    mounted = false;
    attached?.release();
    attached = null;
    // Releasing the query manager dropped its mutations and stopped its queries: a later mount
    // with the same render must sync both again.
    steps.syncQueries = step();
    steps.syncMutations = step();
    stopListening?.();
    stopListening = null;
    releaseStore?.();
    releaseStore = null;
    committed = null;
    committedOut = null;
    reportSkipped = false;
    reporter.clearRenderErrors();
    stream.unmount();
  }

  return {
    render,
    mount,
    commit,
    unmount,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    retry() {
      if (!last || last.bundleBlocked) return;
      const { queryManager } = last.view;
      queryManager.invalidate(queryErrorsOf(queryManager.getSnapshot()).map((e) => e.statementId!));
    },
    refresh() {
      if (!last || last.bundleBlocked) return;
      const { queryManager } = last.view;
      if (!queryManager.isAnyLoading()) queryManager.invalidate();
    },
    getParseResult: () => last?.result ?? null,
    setRenderError(owner, failure) {
      // Skip during streaming — render errors are transient and onError won't fire until streaming stops
      if (reporter.setRenderError(owner, failure, !!last?.inputStreaming)) renderErrorsChanged();
    },
    reportOnServer() {
      if (!last) return;
      deliverParseResult(last);
      reportFor(last);
    },
  };
}
