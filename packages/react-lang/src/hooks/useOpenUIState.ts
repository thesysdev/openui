import type { ActionEvent, OpenUIError, ParseResult, QuerySnapshot } from "@openuidev/lang-core";
import { phasesOf } from "@openuidev/lang-core/internal/react";
import {
  createMessageRuntime,
  type MessageCallbacks,
  type MessageTree,
  type ToolProviderInput,
} from "@openuidev/lang-core/runtime";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { OpenUIContextValue } from "../context";
import type { Library } from "../library";
import { useOpenUIErrors } from "./useOpenUIErrors";
import { useStreamingObservability } from "./useStreamingObservability";

export interface UseOpenUIStateOptions {
  /** Raw response: openui-lang code, or a stored message with protocol markers. */
  response: string | null;
  library: Library;
  isStreaming: boolean;
  onAction?: (event: ActionEvent) => void;
  onStateUpdate?: (state: Record<string, unknown>) => void;
  initialState?: Record<string, any>;
  /** Tool provider for Query/Mutation data fetching — a function map or an MCP client. */
  toolProvider?: ToolProviderInput;
  /** Callback for structured, LLM-friendly errors. See OpenUIError type. */
  onError?: (errors: OpenUIError[]) => void;
  /** Called with the raw parse result whenever it changes. */
  onParseResult?: (result: ParseResult | null) => void;
  publishObservability?: boolean;
}

export interface OpenUIState {
  /** Evaluated result (props resolved to concrete values). Used by Renderer. */
  result: ParseResult | null;
  /** Raw parse result (AST nodes in props). Used by onParseResult callback. */
  parseResult: ParseResult | null;
  contextValue: OpenUIContextValue;
  /** Whether any Query is currently fetching data. */
  isQueryLoading: boolean;
  /** Failed queries whose fallback values must not be presented as current data. */
  queryErrors: OpenUIError[];
  retryQueries: () => void;
}

/**
 * Core state hook: React's slots around the message runtime from `@openuidev/lang-core/runtime`.
 * Each memo and effect keeps its own dependency list (React is the only memo authority here);
 * the runtime holds the logic and every gate.
 */
export function useOpenUIState(
  {
    response: raw,
    library,
    isStreaming,
    onAction,
    onStateUpdate,
    initialState,
    toolProvider,
    onError,
    onParseResult,
    publishObservability,
  }: UseOpenUIStateOptions,
  renderDeep: (value: unknown) => React.ReactNode,
): OpenUIState {
  // ─── Callbacks, read live by the runtime ───
  const callbacksRef = useRef<MessageCallbacks>({});
  callbacksRef.current = { onAction, onStateUpdate, onError, onParseResult };
  const [runtime] = useState(() => createMessageRuntime(() => callbacksRef.current));
  const ph = phasesOf(runtime);

  // Strip protocol markers and read Cloud scripts; plain responses pass through unchanged.
  const bundle = useMemo(() => ph.readBundle(raw, isStreaming), [raw, isStreaming]);
  const blocked = ph.isBlocked(bundle, isStreaming);
  const bundleBlocked = ph.isBundleBlocked(bundle, blocked);
  // Keep the last completed script revision while an edit streams its base and patches.
  const settledScripts = ph.settleScripts(bundle, blocked);
  const scriptRevision = settledScripts.revision;
  const scriptNames = settledScripts.names;

  // ─── Streaming parser (incremental — caches completed statements) ───
  const schema = useMemo(() => ph.schemaOf(library), [library]);
  const sp = useMemo(() => ph.createParser(schema, library.root), [schema, library.root]);
  const functions = useMemo(
    () => ph.functionsOf(schema, library.functions),
    [schema, library.functions],
  );

  // ─── Parse result ───
  const { result, parseError } = useMemo(
    () => ph.parse(sp, bundle, isStreaming),
    [sp, bundle.program, bundle.error, isStreaming],
  );

  // ─── Store (holds everything: $bindings + form fields) ───
  const store = useMemo(() => ph.createStore(), []);

  // ─── QueryManager ───
  const resolvedToolProvider = ph.resolveToolProvider(toolProvider);
  const queryManager = useMemo(
    () => ph.createQueryManager(resolvedToolProvider),
    [resolvedToolProvider],
  );

  useEffect(() => ph.attachQueries(view), [queryManager]);

  // ─── Initialize Store ───
  useEffect(() => ph.initState(view), [result?.stateDeclarations, store, initialState]);

  // ─── Subscribe to Store and QueryManager for re-renders ───
  const storeSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const querySnapshot = useSyncExternalStore(
    queryManager.subscribe,
    queryManager.getSnapshot,
    queryManager.getSnapshot,
  ) as QuerySnapshot;

  // ─── Build EvaluationContext ───
  const evaluationContext = useMemo(
    () => ph.evaluationContext(store, queryManager, functions, schema.actions),
    [store, queryManager, functions, schema.actions],
  );

  // A query calling a Cloud script refetches when the settled scripts change.
  const scriptDeps = useMemo(() => ph.scriptDeps(settledScripts), [scriptRevision, scriptNames]);

  const fields = useMemo(() => ph.fieldAccess(store), [store]);
  const triggerAction = useMemo(
    () =>
      ph.triggerAction({
        bundleBlocked,
        queryManager,
        evaluationContext,
        store,
        fields,
        actions: schema.actions,
      }),
    [bundleBlocked, queryManager, evaluationContext, fields, store, schema.actions],
  );

  const view = ph.view({
    response: raw,
    bundle,
    program: bundle.program,
    result,
    parseError,
    isStreaming: blocked,
    streaming: isStreaming,
    bundleBlocked,
    library,
    schema,
    initialState,
    store,
    queryManager,
    evaluationContext,
    scriptDeps,
    triggerAction,
    getFieldValue: fields.getFieldValue,
    setFieldValue: fields.setFieldValue,
    applyDefault: ph.applyDefault(blocked, fields.setFieldValue),
  });

  // ─── Evaluate and submit queries ───
  // storeSnapshot: a state value the queries read changed.
  useEffect(
    () => ph.syncQueries(view),
    [blocked, result?.queryStatements, queryManager, evaluationContext, scriptDeps, storeSnapshot],
  );

  // ─── Register mutations ───
  useEffect(
    () => ph.syncMutations(view),
    [blocked, result?.mutationStatements, evaluationContext, queryManager],
  );

  // ─── Fire onStateUpdate when Store changes ───
  useEffect(() => ph.listen(view), [store]);

  const isQueryLoading = ph.isQueryLoading(view, querySnapshot);
  const queryErrors = useMemo(() => ph.queryErrors(querySnapshot), [querySnapshot]);
  const retryQueries = useCallback(
    () => ph.retryQueries(view, queryErrors),
    [bundleBlocked, queryManager, queryErrors],
  );

  // ─── Evaluate props ───
  const tree = useMemo<MessageTree>(
    () => ph.evaluate(view),
    [result, evaluationContext, library, store, storeSnapshot, querySnapshot],
  );

  const contextValue = useMemo<OpenUIContextValue>(
    () => ({
      library,
      renderNode: renderDeep,
      triggerAction,
      isStreaming: blocked,
      getFieldValue: fields.getFieldValue,
      setFieldValue: fields.setFieldValue,
      store,
      evaluationContext,
      reportError: runtime.reportRenderError,
      isQueryLoading,
      getParseResult: view.getParseResult,
      queryManager,
    }),
    [
      library,
      renderDeep,
      blocked,
      isQueryLoading,
      triggerAction,
      fields,
      store,
      evaluationContext,
      runtime,
      queryManager,
      // A store write or new query results give a new value, so memoized components re-render
      storeSnapshot,
      querySnapshot,
    ],
  );

  // Keep error collection first: its effect refreshes this ref before the
  // observability effect publishes the terminal stream event.
  const parseExceptionRef = useRef<OpenUIError | null>(null);
  parseExceptionRef.current = parseError;
  const runtimeErrorsRef = useRef<OpenUIError[]>([]);
  runtimeErrorsRef.current = tree.runtimeErrors;
  const { errorsRef, errorRevision } = useOpenUIErrors({
    response: bundle.program,
    isStreaming,
    result,
    evaluatedResult: tree.result,
    library,
    querySnapshot,
    parseExceptionRef,
    runtimeErrorsRef,
    runtime,
  });

  useStreamingObservability({
    response: bundle.program,
    isStreaming,
    result,
    errorsRef,
    errorRevision,
    publish: publishObservability,
    __libraryId: library.__libraryId,
  });

  // Fire onParseResult with the RAW parse result (not evaluated),
  // so hosts only see changes when the parser output actually changes.
  useEffect(() => ph.deliverParseResult(view), [result]);

  return {
    result: tree.result,
    parseResult: result,
    contextValue,
    isQueryLoading,
    queryErrors,
    retryQueries,
  };
}
