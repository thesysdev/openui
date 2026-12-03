/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIState.ts and Renderer.tsx.
 *
 * One runtime per message. It owns every gate (blocked, bundle, streaming) and every lifetime
 * (store, query manager, error list). Views call it; they never branch on its state.
 *
 * - Ports call `derive`, `evaluate`, `mount`, `commit`, `unmount` (see PORTING.md).
 * - React calls the unkeyed phases (`phasesOf`) from its own hook slots, so React's dependency
 *   lists stay the only memo authority for React and its timing is unchanged.
 */
import type { Library, LibraryJSONSchema } from "../../library";
import { createStreamingParser, type StreamParser } from "../../parser/parser";
import {
  type ActionEvent,
  type ElementNode,
  type OpenUIError,
  type ParseResult,
} from "../../parser/types";
import { evaluateRoot, type EvalContext } from "../evaluate-tree";
import { evaluate, type EvaluationContext, type RuntimeFunction } from "../evaluator";
import {
  createQueryManager,
  type QueryManager,
  type QuerySnapshot,
  type ToolProvider,
} from "../queryManager";
import { createStore, type Store } from "../store";
import { createTriggerAction, type TriggerAction } from "./actions";
import { createErrorReporter, type ErrorInput, type ErrorReport } from "./errors";
import { libraryFunctions } from "./library-cache";
import { parseResponseBundle, type ResponseBundle } from "./response";
import {
  createApplyDefault,
  createFieldAccess,
  createStoreLifecycle,
  unwrapFieldValue,
  type DefaultValueRequest,
  type FieldAccess,
  type GetFieldValue,
  type SetFieldValue,
} from "./state";
import { createToolProviderResolver, type ToolProviderInput } from "./tools";

// ─── Public types ───

/** What a message renders: the props a Renderer receives. */
export interface MessageInputs {
  /** Raw response: openui-lang code, or a stored message with protocol markers. */
  response: string | null;
  /** Whether the LLM is still streaming this response. */
  isStreaming: boolean;
  library: Library<any, any>;
  /** State restored from a previous session: `$`-keys are bindings, other keys forms. */
  initialState?: Record<string, any>;
  toolProvider?: ToolProviderInput;
}

/** The app's callbacks. Read live on every call, so a new function never re-creates anything. */
export interface MessageCallbacks {
  onAction?(event: ActionEvent): void;
  onStateUpdate?(state: Record<string, unknown>): void;
  onError?(errors: OpenUIError[]): void;
  /** The raw (unevaluated) parse result, once per new result. */
  onParseResult?(result: ParseResult | null): void;
}

/** The response's parse: the result, and the parser failure when it crashed. */
export interface ParsedResponse {
  result: ParseResult | null;
  parseError: OpenUIError | null;
}

/** The last completed Cloud script revision (kept while an edit streams its base and patches). */
export interface SettledScripts {
  revision: string | null;
  names: Set<string>;
}

/** Everything a view reads for one message, derived from its inputs. */
export interface MessageView {
  /** The program: the response without protocol markers. */
  readonly program: string;
  readonly result: ParseResult | null;
  readonly parseError: OpenUIError | null;
  /**
   * What components see as streaming: the input is streaming, or a framed response is not complete
   * yet. Components disable interactions on it.
   */
  readonly isStreaming: boolean;
  /**
   * The `isStreaming` input as given. The runtime gates error reports on it; components read
   * `isStreaming`.
   */
  readonly inputStreaming: boolean;
  readonly bundleBlocked: boolean;
  readonly library: Library<any, any>;
  readonly initialState: Record<string, any> | undefined;
  readonly store: Store;
  readonly queryManager: QueryManager;
  readonly evaluationContext: EvaluationContext;
  readonly scriptDeps: (toolName: string) => Record<string, unknown> | undefined;
  readonly triggerAction: TriggerAction;
  readonly getFieldValue: GetFieldValue;
  readonly setFieldValue: SetFieldValue;
  /** The set-default rule (call from an effect whenever its inputs change); the gate is inside. */
  readonly applyDefault: (request: DefaultValueRequest) => void;
  /** The current raw parse result. A function, so it never changes identity. */
  readonly getParseResult: () => ParseResult | null;
  /** Refetch the failed queries (reads the current query errors). */
  readonly retryQueries: () => void;
}

/** The evaluated message. */
export interface MessageTree {
  root: ElementNode | null;
  /** The parse result with its root evaluated. */
  result: ParseResult | null;
  /** Errors from the last prop evaluation. */
  runtimeErrors: OpenUIError[];
  /** Whether any query is waiting for generation or fetching. */
  isQueryLoading: boolean;
  /** Failed queries whose fallback values must not be shown as current data. */
  queryErrors: OpenUIError[];
}

/** A tree before its query state is added. */
export type EvaluatedTree = Omit<MessageTree, "isQueryLoading" | "queryErrors">;

/** The port-facing runtime. */
export interface MessageRuntime {
  /** Pure for ports: no store write, no notification. */
  derive(inputs: MessageInputs): MessageView;
  /** Memoized on (result, context, library, store and query snapshots). */
  evaluate(view: MessageView): MessageTree;
  /** Client only: attach the query manager, listen to the store, then commit. */
  mount(view: MessageView): void;
  /** Keyed and idempotent: every step runs only when its inputs changed. */
  commit(view: MessageView): void;
  /** Release what the message holds. */
  unmount(): void;
  /**
   * Server rendering only (nothing is mounted): calls `onParseResult` with `view`'s parse result
   * and reports its errors to `onError`. Call it once per server render, in a port whose 0.4
   * server render called those callbacks (vue-lang, angular-lang).
   */
  reportOnServer(view: MessageView): void;
  /** Store and query notifications (not errors). */
  subscribe(listener: () => void): () => void;
  epoch(): number;
  /** Ignored while streaming. Without an owner, the error is reported once. */
  reportRenderError(error: OpenUIError, owner?: object): void;
  clearRenderError(owner: object): void;
}

/** The pieces `derive` is made of, for a framework that memoizes them itself (React). */
export interface MessagePhases {
  // ─── Derive parts: each is called from the framework's own memo slot ───
  readBundle(response: string | null, isStreaming: boolean): ResponseBundle;
  /** Records the settled scripts when not blocked; returns the settled ones. */
  settleScripts(bundle: ResponseBundle, blocked: boolean): SettledScripts;
  isBlocked(bundle: ResponseBundle, isStreaming: boolean): boolean;
  isBundleBlocked(bundle: ResponseBundle, blocked: boolean): boolean;
  schemaOf(library: Library<any, any>): LibraryJSONSchema;
  createParser(schema: LibraryJSONSchema, root: string | undefined): StreamParser;
  functionsOf(
    schema: LibraryJSONSchema,
    functions: Library<any, any>["functions"],
  ): Record<string, RuntimeFunction>;
  parse(parser: StreamParser, bundle: ResponseBundle, isStreaming: boolean): ParsedResponse;
  createStore(): Store;
  /** The provider the query manager is built from: one stable adapter per runtime (null for none). */
  resolveToolProvider(input: ToolProviderInput | undefined): ToolProvider | null;
  createQueryManager(provider: ToolProvider | null): QueryManager;
  evaluationContext(
    store: Store,
    queryManager: QueryManager,
    functions: Record<string, RuntimeFunction>,
    actions: LibraryJSONSchema["actions"],
  ): EvaluationContext;
  scriptDeps(settled: SettledScripts): (toolName: string) => Record<string, unknown> | undefined;
  fieldAccess(store: Store): FieldAccess;
  triggerAction(parts: {
    bundleBlocked: boolean;
    queryManager: QueryManager;
    evaluationContext: EvaluationContext;
    store: Store;
    fields: FieldAccess;
    actions: LibraryJSONSchema["actions"];
  }): TriggerAction;
  applyDefault(
    blocked: boolean,
    setFieldValue: SetFieldValue,
  ): (request: DefaultValueRequest) => void;
  /** Assemble the view of this render; records the live result and streaming flag. */
  view(parts: Omit<MessageView, "getParseResult" | "retryQueries">): MessageView;

  // ─── Effects ───
  attachQueries(view: MessageView): () => void;
  initState(view: MessageView): void;
  syncQueries(view: MessageView): void;
  syncMutations(view: MessageView): void;
  listen(view: MessageView): () => void;
  reportErrors(input: ErrorInput, onChanged?: () => void): ErrorReport;
  deliverParseResult(view: MessageView): void;

  // ─── Render reads ───
  /** Unmemoized prop evaluation (the tree without its query state). */
  evaluate(view: MessageView): EvaluatedTree;
  isQueryLoading(view: MessageView, snapshot: QuerySnapshot): boolean;
  queryErrors(snapshot: QuerySnapshot): OpenUIError[];
  retryQueries(view: MessageView, queryErrors: readonly OpenUIError[]): void;
}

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

const phasesKey = new WeakMap<MessageRuntime, MessagePhases>();

/** The React-only phases of a runtime. */
export function phasesOf(runtime: MessageRuntime): MessagePhases {
  const phases = phasesKey.get(runtime);
  if (!phases) throw new Error("[openui] phasesOf: not a runtime from createMessageRuntime");
  return phases;
}

// ─── Runtime ───

export function createMessageRuntime(callbacks: () => MessageCallbacks): MessageRuntime {
  // Live reads, written by each derive (a render), as react-lang 1.2's refs were.
  let settled: SettledScripts = { revision: null, names: new Set<string>() };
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

  const phases: MessagePhases = {
    readBundle: (response, isStreaming) => parseResponseBundle(response, isStreaming),

    settleScripts(bundle, blocked) {
      if (!blocked) {
        settled = {
          revision: "scriptRevision" in bundle ? (bundle.scriptRevision ?? null) : null,
          names: bundle.scripts,
        };
      }
      return settled;
    },

    isBlocked: (bundle, isStreaming) => isStreaming || !bundle.complete || !!bundle.error,
    // Bare DSL keeps its existing manager, cached results and imperative actions while streaming.
    isBundleBlocked: (bundle, blocked) => bundle.isBundle && blocked,

    schemaOf: (library) => library.toJSONSchema(),
    createParser: (schema, root) => createStreamingParser(schema, root),
    functionsOf: (schema, functions) => libraryFunctions(schema, functions),

    parse(parser, bundle, isStreaming) {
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
    },

    createStore: () => createStore(),

    // One stable adapter that reads the current provider on every call: a new provider object
    // keeps the query manager and its results.
    resolveToolProvider: (input) => resolveToolProvider(input),

    createQueryManager: (provider) => createQueryManager(provider),

    evaluationContext: (store, queryManager, functions, actions) => ({
      getState: (name: string) => unwrapFieldValue(store.get(name)),
      resolveRef: (name: string) => {
        const mutResult = queryManager.getMutationResult(name);
        if (mutResult) return mutResult;
        return queryManager.getResult(name);
      },
      functions,
      actions,
    }),

    // A query calling a Cloud script refetches when the settled scripts change.
    scriptDeps:
      ({ revision, names }) =>
      (toolName: string) =>
        names.has(toolName) ? { __openuiScriptRevision: revision } : undefined,

    fieldAccess: (store) => createFieldAccess(store, onStateUpdate),

    triggerAction: ({ bundleBlocked, queryManager, evaluationContext, store, fields, actions }) =>
      createTriggerAction({
        bundleBlocked,
        queryManager,
        evaluationContext,
        store,
        actions,
        getFormPayload: fields.getFormPayload,
        onAction: () => callbacks().onAction,
        getParseResult,
      }),

    applyDefault: (blocked, setFieldValue) => createApplyDefault(blocked, setFieldValue),

    view(parts) {
      currentResult = parts.result;
      rawStreaming = parts.inputStreaming;
      const view: MessageView = {
        ...parts,
        getParseResult,
        retryQueries: () => {
          const snapshot = view.queryManager.getSnapshot();
          phases.retryQueries(view, phases.queryErrors(snapshot));
        },
      };
      return view;
    },

    attachQueries(view) {
      const queryManager = view.queryManager;
      queryManager.activate();
      return () => queryManager.dispose();
    },

    initState(view) {
      lifecycle.initialize(view.store, view.result?.stateDeclarations, view.initialState);
    },

    syncQueries(view) {
      // Keep the existing query lifecycle until streaming finishes and the bundle is ready.
      if (view.isStreaming) return;
      // Always call: an empty list clears removed queries and their errors. The context reads the
      // store and query results live: the manager evaluates a query again after a fetch it waits on.
      view.queryManager.evaluateStatements(
        view.result?.queryStatements ?? [],
        view.evaluationContext,
        { extraDeps: view.scriptDeps },
      );
    },

    syncMutations(view) {
      if (view.isStreaming) return;
      const mutStmts = view.result?.mutationStatements ?? [];
      const nodes = mutStmts.map((mn) => ({
        statementId: mn.statementId,
        toolName: mn.toolAST ? (evaluate(mn.toolAST, view.evaluationContext) as string) : "",
      }));
      // Always call — empty array clears removed mutations and their errors
      view.queryManager.registerMutations(nodes);
    },

    listen: (view) => lifecycle.listen(view.store, onStateUpdate),

    reportErrors(input, onChanged) {
      return reporter.report(
        input,
        () => {
          const drained = [...renderErrors, ...ownedRenderErrors.values()];
          renderErrors.length = 0;
          return drained;
        },
        callbacks().onError,
        onChanged,
      );
    },

    deliverParseResult(view) {
      callbacks().onParseResult?.(view.result);
    },

    evaluate(view) {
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
    },

    isQueryLoading: (view, snapshot) =>
      snapshot.__openui_loading.length > 0 ||
      (view.inputStreaming && view.bundleBlocked && (view.result?.queryStatements.length ?? 0) > 0),

    queryErrors: (snapshot) => snapshot.__openui_errors.filter((error) => error.source === "query"),

    retryQueries(view, queryErrors) {
      if (view.bundleBlocked) return;
      view.queryManager.invalidate(queryErrors.map((error) => error.statementId!));
    },
  };

  // ─── derive: the phases composed with one memo slot each (React's dependency lists) ───

  const memo = {
    bundle: slot<ResponseBundle>(),
    schema: slot<LibraryJSONSchema>(),
    parser: slot<StreamParser>(),
    functions: slot<Record<string, RuntimeFunction>>(),
    parsed: slot<ParsedResponse>(),
    store: slot<Store>(),
    queryManager: slot<QueryManager>(),
    context: slot<EvaluationContext>(),
    scriptDeps: slot<(toolName: string) => Record<string, unknown> | undefined>(),
    fields: slot<FieldAccess>(),
    trigger: slot<TriggerAction>(),
    applyDefault: slot<(request: DefaultValueRequest) => void>(),
    view: slot<MessageView>(),
    evaluated: slot<EvaluatedTree>(),
    queryErrors: slot<OpenUIError[]>(),
    tree: slot<MessageTree>(),
  };

  function derive(inputs: MessageInputs): MessageView {
    const { response, isStreaming, library, initialState } = inputs;
    const bundle = memo.bundle([response, isStreaming], () =>
      phases.readBundle(response, isStreaming),
    );
    const blocked = phases.isBlocked(bundle, isStreaming);
    const bundleBlocked = phases.isBundleBlocked(bundle, blocked);
    const scripts = phases.settleScripts(bundle, blocked);
    const schema = memo.schema([library], () => phases.schemaOf(library));
    const parser = memo.parser([schema, library.root], () =>
      phases.createParser(schema, library.root),
    );
    const functions = memo.functions([schema, library.functions], () =>
      phases.functionsOf(schema, library.functions),
    );
    const parsed = memo.parsed([parser, bundle.program, bundle.error, isStreaming], () =>
      phases.parse(parser, bundle, isStreaming),
    );
    const store = memo.store([], () => phases.createStore());
    const provider = phases.resolveToolProvider(inputs.toolProvider);
    const queryManager = memo.queryManager([provider], () => phases.createQueryManager(provider));
    const evaluationContext = memo.context([store, queryManager, functions, schema.actions], () =>
      phases.evaluationContext(store, queryManager, functions, schema.actions),
    );
    const scriptDeps = memo.scriptDeps([scripts.revision, scripts.names], () =>
      phases.scriptDeps(scripts),
    );
    const fields = memo.fields([store], () => phases.fieldAccess(store));
    const triggerAction = memo.trigger(
      [bundleBlocked, queryManager, evaluationContext, fields, store, schema.actions],
      () =>
        phases.triggerAction({
          bundleBlocked,
          queryManager,
          evaluationContext,
          store,
          fields,
          actions: schema.actions,
        }),
    );
    const applyDefault = memo.applyDefault([blocked, fields.setFieldValue], () =>
      phases.applyDefault(blocked, fields.setFieldValue),
    );
    const parts = {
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
    };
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
      () => phases.view(parts),
    );
  }

  // The store and query snapshots the last evaluate read, compared again at mount.
  let evaluatedSnapshots: { store: unknown; queries: unknown } | null = null;

  function evaluateView(view: MessageView): MessageTree {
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
      () => phases.evaluate(view),
    );
    const snapshot = view.queryManager.getSnapshot();
    const isQueryLoading = phases.isQueryLoading(view, snapshot);
    const queryErrors = memo.queryErrors([snapshot], () => phases.queryErrors(snapshot));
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

  function reconcileQueries(view: MessageView) {
    if (attached?.queryManager === view.queryManager) return;
    attached?.release();
    const queryManager = view.queryManager;
    const detach = phases.attachQueries(view);
    const unsubscribe = queryManager.subscribe(bump);
    attached = {
      queryManager,
      release: () => {
        unsubscribe();
        detach();
      },
    };
  }

  function commit(view: MessageView): void {
    if (!mounted) return;
    reconcileQueries(view);
    steps.initState([view.result?.stateDeclarations, view.store, view.initialState], () =>
      phases.initState(view),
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
      () => phases.syncQueries(view),
    );
    steps.syncMutations(
      [
        view.isStreaming,
        view.result?.mutationStatements,
        view.evaluationContext,
        view.queryManager,
      ],
      () => phases.syncMutations(view),
    );
    const tree = evaluateView(view);
    const querySnapshot = view.queryManager.getSnapshot();
    committed = view;
    steps.errors(
      [view.inputStreaming, view.program, view.result, tree.result, querySnapshot, view.library],
      () => reportFor(view),
    );
    steps.parseResult([view.result], () => phases.deliverParseResult(view));
  }

  /** The commit's error report for `view` (step 6), also re-run when owned render errors change. */
  function reportFor(view: MessageView): void {
    const tree = evaluateView(view);
    phases.reportErrors({
      response: view.program,
      isStreaming: view.inputStreaming,
      result: view.result,
      library: view.library,
      parseError: view.parseError,
      runtimeErrors: tree.runtimeErrors,
      queryErrors: view.queryManager.getSnapshot().__openui_errors,
    });
  }

  // A boundary reports or clears its (owned) render error after the commit's errors step has
  // run. Re-run the report against the last committed view, once per microtask, so onError
  // sees the change with no other input change. Unowned errors (React) are drained
  // by React's own report and are unaffected.
  let committed: MessageView | null = null;
  let reportQueued = false;
  function ownedErrorsChanged(): void {
    if (!mounted || reportQueued) return;
    reportQueued = true;
    queueMicrotask(() => {
      reportQueued = false;
      if (mounted && committed) reportFor(committed);
    });
  }

  function mount(view: MessageView): void {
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
    stopListening = phases.listen(view);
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

  const runtime: MessageRuntime = {
    derive,
    evaluate: evaluateView,
    mount,
    commit,
    unmount,
    reportOnServer(view) {
      phases.deliverParseResult(view);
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
  phasesKey.set(runtime, phases);
  return runtime;
}
