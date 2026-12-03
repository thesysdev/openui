/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIState.ts and Renderer.tsx.
 *
 * One runtime per message. It owns every gate (blocked, bundle, streaming) and every lifetime
 * (store, query manager, error list). Views call it; they never branch on its state.
 * Ports call `derive`, `evaluate`, `mount`, `commit`, `unmount`; `__tests__/headless.ts` is the
 * reference driver.
 */
import type { LibraryJSONSchema } from "../../library";
import { createStreamingParser, type StreamParser } from "../../parser/parser";
import type { OpenUIError, ParseResult } from "../../parser/types";
import { evaluateRoot, type EvalContext } from "../evaluate-tree";
import { evaluate, type EvaluationContext, type RuntimeFunction } from "../evaluator";
import { createQueryManager, type QueryManager, type QuerySnapshot } from "../queryManager";
import { createStore, type Store } from "../store";
import { createTriggerAction, type TriggerAction } from "./actions";
import { createErrorReporter } from "./errors";
import { libraryFunctions } from "./library-cache";
import { parseResponseBundle, type ResponseBundle } from "./response";
import {
  createApplyDefault,
  createFieldAccess,
  createStoreLifecycle,
  unwrapFieldValue,
  type DefaultValueRequest,
  type FieldAccess,
} from "./state";
import { createToolProviderResolver } from "./tools";
import type {
  RendererCallbacks,
  RendererInputs,
  RendererRuntime,
  RendererTree,
  RendererView,
} from "./types";

// ─── Helpers ───

type Deps = readonly unknown[];

function sameDeps(a: Deps | null, b: Deps): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

/** One memo slot, React `useMemo` semantics (Object.is per dependency). */
function slot<T>() {
  let deps: Deps | null = null;
  let value: T;
  return (next: Deps, compute: () => T): T => {
    if (sameDeps(deps, next)) return value;
    value = compute();
    deps = next;
    return value;
  };
}

/**
 * One commit step: runs `run` when its key changed. Unlike `slot`, it holds no value and records
 * the key before running, so a step that throws is not retried with the same key.
 */
function step() {
  let key: Deps | null = null;
  return (next: Deps, run: () => void): void => {
    if (sameDeps(key, next)) return;
    key = next;
    run();
  };
}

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

/** A tree before its query state is added. */
type EvaluatedTree = Omit<RendererTree, "isQueryLoading" | "queryErrors">;

// ─── Runtime ───

export function createRendererRuntime(callbacks: () => RendererCallbacks): RendererRuntime {
  // Live reads, written by each derive (a render), as react-lang 1.2's refs were.
  // `settled` is the last completed Cloud script revision (kept while an edit streams its base
  // and patches).
  let settled: { revision: string | null; names: Set<string> } = {
    revision: null,
    names: new Set<string>(),
  };
  let currentResult: ParseResult | null = null;
  let rawStreaming = false;
  const resolveToolProvider = createToolProviderResolver();

  const lifecycle = createStoreLifecycle();
  const reporter = createErrorReporter();
  let runtimeErrors: OpenUIError[] = [];
  const renderErrors: OpenUIError[] = [];
  const ownedRenderErrors = new Map<object, OpenUIError>();

  const getParseResult = () => currentResult;

  const onStateUpdate = () => callbacks().onStateUpdate;

  /** Unmemoized prop evaluation (the tree without its query state). */
  function evaluateTree(view: RendererView): EvaluatedTree {
    const result = view.result;
    if (!result?.root && !result?.rootExpression) {
      return { root: result?.root ?? null, result, runtimeErrors };
    }
    // Fresh errors array each pass — avoids mutating memoized context
    const errors: OpenUIError[] = [];
    const evalCtx: EvalContext = {
      ctx: view.evaluationContext,
      library: view.library,
      store: view.store,
      errors,
    };
    try {
      const evaluatedRoot = evaluateRoot(result, evalCtx);
      runtimeErrors = errors;
      return {
        root: evaluatedRoot,
        result: { ...result, root: evaluatedRoot },
        runtimeErrors,
      };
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

  // ─── derive: one memo slot per part (react-lang 1.2's dependency lists) ───

  const memo = {
    bundle: slot<ResponseBundle>(),
    schema: slot<LibraryJSONSchema>(),
    parser: slot<StreamParser>(),
    functions: slot<Record<string, RuntimeFunction>>(),
    parsed: slot<ReturnType<typeof parse>>(),
    store: slot<Store>(),
    queryManager: slot<QueryManager>(),
    context: slot<EvaluationContext>(),
    scriptDeps: slot<(toolName: string) => Record<string, unknown> | undefined>(),
    fields: slot<FieldAccess>(),
    trigger: slot<TriggerAction>(),
    applyDefault: slot<(request: DefaultValueRequest) => void>(),
    view: slot<RendererView>(),
    evaluated: slot<EvaluatedTree>(),
    queryErrors: slot<OpenUIError[]>(),
    tree: slot<RendererTree>(),
  };

  function derive(inputs: RendererInputs): RendererView {
    const { response, isStreaming, library, initialState } = inputs;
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
    const schema = memo.schema([library], () => library.toJSONSchema());
    const parser = memo.parser([schema, library.root], () =>
      createStreamingParser(schema, library.root),
    );
    const functions = memo.functions([schema, library.functions], () =>
      libraryFunctions(schema, library.functions),
    );
    const parsed = memo.parsed([parser, bundle.program, bundle.error, isStreaming], () =>
      parse(parser, bundle, isStreaming),
    );
    const store = memo.store([], () => createStore());
    // One stable adapter that reads the current provider on every call: a new provider object
    // keeps the query manager and its results.
    const provider = resolveToolProvider(inputs.toolProvider);
    const queryManager = memo.queryManager([provider], () => createQueryManager(provider));
    const evaluationContext = memo.context(
      [store, queryManager, functions, schema.actions],
      (): EvaluationContext => ({
        getState: (name: string) => unwrapFieldValue(store.get(name)),
        resolveRef: (name: string) => {
          const mutResult = queryManager.getMutationResult(name);
          if (mutResult) return mutResult;
          return queryManager.getResult(name);
        },
        functions,
        actions: schema.actions,
      }),
    );
    // A query calling a Cloud script refetches when the settled scripts change.
    const scriptDeps = memo.scriptDeps([scripts.revision, scripts.names], () => {
      const { revision, names } = scripts;
      return (toolName: string) =>
        names.has(toolName) ? { __openuiScriptRevision: revision } : undefined;
    });
    const fields = memo.fields([store], () => createFieldAccess(store, onStateUpdate));
    const triggerAction = memo.trigger(
      [bundleBlocked, queryManager, evaluationContext, fields, store, schema.actions],
      () =>
        createTriggerAction({
          bundleBlocked,
          queryManager,
          evaluationContext,
          store,
          actions: schema.actions,
          getFormPayload: fields.getFormPayload,
          onAction: () => callbacks().onAction,
          getParseResult,
        }),
    );
    const applyDefault = memo.applyDefault([blocked, fields.setFieldValue], () =>
      createApplyDefault(blocked, fields.setFieldValue),
    );
    return memo.view(
      [
        bundle.program,
        parsed.result,
        parsed.parseError,
        blocked,
        isStreaming,
        bundleBlocked,
        library,
        initialState,
        store,
        queryManager,
        evaluationContext,
        scriptDeps,
        triggerAction,
        fields.getFieldValue,
        fields.setFieldValue,
        applyDefault,
      ],
      () => {
        // The live result and streaming flag of this render.
        currentResult = parsed.result;
        rawStreaming = isStreaming;
        const view: RendererView = {
          program: bundle.program,
          result: parsed.result,
          parseError: parsed.parseError,
          isStreaming: blocked,
          inputStreaming: isStreaming,
          bundleBlocked,
          library,
          initialState,
          store,
          queryManager,
          evaluationContext,
          scriptDeps,
          triggerAction,
          getFieldValue: fields.getFieldValue,
          setFieldValue: fields.setFieldValue,
          applyDefault,
          getParseResult,
          retryQueries: () => {
            const queryErrors = queryErrorsOf(view.queryManager.getSnapshot());
            if (view.bundleBlocked) return;
            view.queryManager.invalidate(queryErrors.map((error) => error.statementId!));
          },
        };
        return view;
      },
    );
  }

  // The store and query snapshots the last evaluate read, compared again at mount.
  let evaluatedSnapshots: { store: unknown; queries: unknown } | null = null;

  function evaluateView(view: RendererView): RendererTree {
    evaluatedSnapshots = {
      store: view.store.getSnapshot(),
      queries: view.queryManager.getSnapshot(),
    };
    const evaluated = memo.evaluated(
      [
        view.result,
        view.evaluationContext,
        view.library,
        view.store,
        view.store.getSnapshot(),
        view.queryManager.getSnapshot(),
      ],
      () => evaluateTree(view),
    );
    const snapshot = view.queryManager.getSnapshot();
    const isQueryLoading =
      snapshot.__openui_loading.length > 0 ||
      (view.inputStreaming && view.bundleBlocked && (view.result?.queryStatements.length ?? 0) > 0);
    const queryErrors = memo.queryErrors([snapshot], () => queryErrorsOf(snapshot));
    return memo.tree([evaluated, isQueryLoading, queryErrors], () => ({
      ...evaluated,
      isQueryLoading,
      queryErrors,
    }));
  }

  // ─── Port lifecycle: keyed commit steps and the epoch ───

  let mounted = false;
  let epoch = 0;
  const listeners = new Set<() => void>();
  const bump = () => {
    epoch++;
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

  function reconcileQueries(view: RendererView) {
    if (attached?.queryManager === view.queryManager) return;
    attached?.release();
    const queryManager = view.queryManager;
    queryManager.activate();
    const unsubscribe = queryManager.subscribe(bump);
    attached = {
      queryManager,
      release: () => {
        unsubscribe();
        queryManager.dispose();
      },
    };
  }

  const deliverParseResult = (view: RendererView) => callbacks().onParseResult?.(view.result);

  function commit(view: RendererView): void {
    if (!mounted) return;
    reconcileQueries(view);
    steps.initState([view.result?.stateDeclarations, view.store, view.initialState], () =>
      lifecycle.initialize(view.store, view.result?.stateDeclarations, view.initialState),
    );
    const storeSnapshot = view.store.getSnapshot();
    steps.syncQueries(
      [
        view.isStreaming,
        view.result?.queryStatements,
        view.queryManager,
        view.evaluationContext,
        view.scriptDeps,
        storeSnapshot,
      ],
      () => {
        // Keep the existing query lifecycle until streaming finishes and the bundle is ready.
        if (view.isStreaming) return;
        // Always call: an empty list clears removed queries and their errors. The context reads
        // the store and query results live: the manager evaluates a query again after a fetch it
        // waits on.
        view.queryManager.evaluateStatements(
          view.result?.queryStatements ?? [],
          view.evaluationContext,
          { extraDeps: view.scriptDeps },
        );
      },
    );
    steps.syncMutations(
      [
        view.isStreaming,
        view.result?.mutationStatements,
        view.evaluationContext,
        view.queryManager,
      ],
      () => {
        if (view.isStreaming) return;
        const mutStmts = view.result?.mutationStatements ?? [];
        const nodes = mutStmts.map((mn) => ({
          statementId: mn.statementId,
          toolName: mn.toolAST ? (evaluate(mn.toolAST, view.evaluationContext) as string) : "",
        }));
        // Always call — empty array clears removed mutations and their errors
        view.queryManager.registerMutations(nodes);
      },
    );
    const tree = evaluateView(view);
    const querySnapshot = view.queryManager.getSnapshot();
    committed = view;
    steps.errors(
      [view.inputStreaming, view.program, view.result, tree.result, querySnapshot, view.library],
      () => reportFor(view),
    );
    steps.parseResult([view.result], () => deliverParseResult(view));
  }

  /** The commit's error report for `view`, also re-run when owned render errors change. */
  function reportFor(view: RendererView): void {
    const tree = evaluateView(view);
    reporter.report(
      {
        response: view.program,
        isStreaming: view.inputStreaming,
        result: view.result,
        library: view.library,
        parseError: view.parseError,
        runtimeErrors: tree.runtimeErrors,
        queryErrors: view.queryManager.getSnapshot().__openui_errors,
      },
      () => {
        const drained = [...renderErrors, ...ownedRenderErrors.values()];
        renderErrors.length = 0;
        return drained;
      },
      callbacks().onError,
    );
  }

  // A boundary reports or clears its (owned) render error after the commit's errors step has
  // run. Re-run the report against the last committed view, once per microtask, so onError
  // sees the change with no other input change. Unowned errors are drained by the next report.
  let committed: RendererView | null = null;
  let reportQueued = false;
  function ownedErrorsChanged(): void {
    if (!mounted || reportQueued) return;
    reportQueued = true;
    queueMicrotask(() => {
      reportQueued = false;
      if (mounted && committed) reportFor(committed);
    });
  }

  function mount(view: RendererView): void {
    if (mounted) return;
    mounted = true;
    const store = view.store;
    releaseStore = store.subscribe(bump);
    // A write made between the last evaluate and this subscription (a child's default value)
    // notified nobody; bump the epoch so the port evaluates again (as useSyncExternalStore does).
    if (
      evaluatedSnapshots &&
      (evaluatedSnapshots.store !== store.getSnapshot() ||
        evaluatedSnapshots.queries !== view.queryManager.getSnapshot())
    ) {
      bump();
    }
    commit(view);
    // After the commit's initialization, as react-lang's listener effect runs after its
    // initialization effect: restored state and declared defaults fire no onStateUpdate.
    stopListening = lifecycle.listen(view.store, onStateUpdate);
  }

  function unmount(): void {
    if (!mounted) return;
    mounted = false;
    attached?.release();
    attached = null;
    // Releasing the query manager dropped its mutations and stopped its queries: a later mount
    // with the same view must sync both again.
    steps.syncQueries = step();
    steps.syncMutations = step();
    stopListening?.();
    stopListening = null;
    releaseStore?.();
    releaseStore = null;
    committed = null;
    renderErrors.length = 0;
    ownedRenderErrors.clear();
  }

  return {
    derive,
    evaluate: evaluateView,
    mount,
    commit,
    unmount,
    reportOnServer(view) {
      deliverParseResult(view);
      reportFor(view);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    epoch: () => epoch,
    reportRenderError(error, owner) {
      // Skip during streaming — render errors are transient and onError won't fire until streaming stops
      if (rawStreaming) return;
      if (!owner) {
        renderErrors.push(error);
        return;
      }
      if (ownedRenderErrors.get(owner) === error) return;
      ownedRenderErrors.set(owner, error);
      ownedErrorsChanged();
    },
    clearRenderError(owner) {
      if (ownedRenderErrors.delete(owner)) ownedErrorsChanged();
    },
  };
}
