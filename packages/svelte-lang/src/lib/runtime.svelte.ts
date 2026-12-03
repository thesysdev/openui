/**
 * The Svelte glue over the lang-core renderer runtime (`@openuidev/lang-core/runtime`):
 *
 * | Call             | Svelte 5                                 |
 * | ---------------- | ---------------------------------------- |
 * | `derive`         | `$derived`                               |
 * | `evaluate(view)` | `$derived` that calls `subscribe()`      |
 * | `subscribe`      | `createSubscriber` (`svelte/reactivity`) |
 * | `mount`          | `onMount`                                |
 * | `commit`         | `$effect`                                |
 * | `unmount`        | `onMount` cleanup                        |
 *
 * Every gate (streaming, bundle completeness, generation) lives in the runtime: nothing here
 * branches on runtime state. lang-core objects are never proxied (`$derived` keeps identity).
 */
import type { ActionEvent, QuerySnapshot } from "@openuidev/lang-core";
import {
  createRendererRuntime,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
} from "@openuidev/lang-core/runtime";
import { getContext, onMount, setContext, untrack } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import type { RendererProps } from "./index.js";

/** One rendered message: the runtime and its reactive reads. Internal: not exported. */
export interface RendererState {
  readonly runtime: RendererRuntime;
  /** The view of the current props (`rt.derive`). */
  readonly view: RendererView;
  /** The evaluated message (`rt.evaluate(view)`). */
  readonly tree: RendererTree;
  /** Changes on every store or query notification: read it to track them. */
  readonly epoch: number;
  /**
   * Parts of the view that keep their identity while text streams in. Reading them instead of
   * `view` keeps readers (fields, boundaries) from re-running on every chunk.
   */
  readonly parts: Pick<
    RendererView,
    | "isStreaming"
    | "store"
    | "queryManager"
    | "evaluationContext"
    | "getFieldValue"
    | "setFieldValue"
    | "applyDefault"
    | "triggerAction"
  >;
  readonly storeSnapshot: Record<string, unknown>;
  readonly querySnapshot: QuerySnapshot;
}

/**
 * Creates the renderer runtime for one Renderer. Call during component init with the `$props()`
 * object: its fields are read live.
 */
export function createRendererState(props: RendererProps): RendererState {
  // setFieldValue(..., shouldTriggerSaveCallback = false) changes the store without saving, as
  // svelte-lang 0.4 did: the store listener's onStateUpdate is held back and the next saving write
  // sends the latest state.
  let holdSave = false;
  const onStateUpdate = (state: Record<string, unknown>) => {
    if (!holdSave) props.onStateUpdate?.(state);
  };

  // Callbacks are read when the runtime calls them, never tracked by the caller's effect.
  const runtime = createRendererRuntime(() =>
    untrack(() => ({
      onAction: props.onAction as ((event: ActionEvent) => void) | undefined,
      onStateUpdate,
      onError: props.onError,
      onParseResult: props.onParseResult,
    })),
  );

  // Tracks store and query notifications. Listens while something reads it in an effect or
  // derived; a read after a pause re-evaluates, so no notification is missed.
  const subscribe = createSubscriber((update) => runtime.subscribe(update));
  const view = $derived(
    runtime.derive({
      response: props.response,
      isStreaming: props.isStreaming ?? false,
      library: props.library,
      initialState: props.initialState,
      toolProvider: props.toolProvider,
    }),
  );
  const tree = $derived.by(() => {
    subscribe();
    return runtime.evaluate(view);
  });
  const isStreaming = $derived(view.isStreaming);
  const store = $derived(view.store);
  const queryManager = $derived(view.queryManager);
  const evaluationContext = $derived(view.evaluationContext);
  const getFieldValue = $derived(view.getFieldValue);
  // Handlers call these: they read the current view when called and need no $derived.
  const triggerAction: RendererView["triggerAction"] = (...args) =>
    untrack(() => view).triggerAction(...args);
  const setFieldValue: RendererView["setFieldValue"] = (
    formName,
    componentType,
    name,
    value,
    shouldTriggerSaveCallback = true,
  ) => {
    holdSave = true;
    try {
      untrack(() => view).setFieldValue(formName, componentType, name, value, false);
    } finally {
      holdSave = false;
    }
    // One save per saving write, with the latest state (held-back writes included).
    if (shouldTriggerSaveCallback) onStateUpdate(store.getSnapshot());
  };
  const applyDefault = $derived(view.applyDefault);
  const storeSnapshot = $derived.by(() => {
    subscribe();
    return store.getSnapshot();
  });
  const querySnapshot = $derived.by(() => {
    subscribe();
    return queryManager.getSnapshot();
  });

  onMount(() => {
    // mount bumps the epoch itself when the store changed before it (a child's set-default
    // effect runs first), as useSyncExternalStore re-reads after subscribing.
    runtime.mount(view);
    return () => runtime.unmount();
  });

  // After every render whose view or epoch changed. Keyed inside: re-running is a no-op.
  // A new initialState only adds or overwrites state (lang-core keys it on content), as in
  // react-lang; it never clears forms.
  $effect(() => {
    const current = view;
    void tree;
    untrack(() => runtime.commit(current));
  });

  return {
    runtime,
    get view() {
      return view;
    },
    get tree() {
      return tree;
    },
    get epoch() {
      subscribe();
      return runtime.epoch();
    },
    parts: {
      get isStreaming() {
        return isStreaming;
      },
      get store() {
        return store;
      },
      get queryManager() {
        return queryManager;
      },
      get evaluationContext() {
        return evaluationContext;
      },
      get getFieldValue() {
        return getFieldValue;
      },
      setFieldValue,
      get applyDefault() {
        return applyDefault;
      },
      triggerAction,
    },
    get storeSnapshot() {
      return storeSnapshot;
    },
    get querySnapshot() {
      return querySnapshot;
    },
  };
}

const RENDERER_CONTEXT_KEY = Symbol("openui-renderer");

export function setRendererState(state: RendererState): void {
  setContext(RENDERER_CONTEXT_KEY, state);
}

/** The renderer runtime of the nearest Renderer (internal: element boundaries, set-default). */
export function getRendererState(): RendererState {
  const state = getContext<RendererState | undefined>(RENDERER_CONTEXT_KEY);
  if (!state) throw new Error("OpenUI components must be rendered within a <Renderer />.");
  return state;
}
