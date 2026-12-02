/**
 * The Svelte glue over the lang-core message runtime (`@openuidev/lang-core/runtime`, PORTING.md):
 *
 * | Call             | Svelte 5                       |
 * | ---------------- | ------------------------------ |
 * | `derive`         | `$derived`                     |
 * | `evaluate(view)` | `$derived` that reads the epoch |
 * | `mount`          | `onMount`                      |
 * | `commit`         | `$effect`                      |
 * | `unmount`        | `onMount` cleanup              |
 *
 * Every gate (streaming, bundle completeness, generation) lives in the runtime: nothing here
 * branches on runtime state. lang-core objects are never proxied (`$derived` keeps identity).
 */
import type { ActionEvent, QuerySnapshot } from "@openuidev/lang-core";
import {
  createMessageRuntime,
  type MessageRuntime,
  type MessageTree,
  type MessageView,
} from "@openuidev/lang-core/runtime";
import { getContext, onMount, setContext, untrack } from "svelte";
import type { RendererProps } from "./index.js";

/** One rendered message: the runtime and its reactive reads. Internal: not exported. */
export interface MessageState {
  readonly runtime: MessageRuntime;
  /** The view of the current props (`rt.derive`). */
  readonly view: MessageView;
  /** The evaluated message (`rt.evaluate(view)`). */
  readonly tree: MessageTree;
  /** Changes on every store or query notification: read it to track them. */
  readonly epoch: number;
  /**
   * Parts of the view that keep their identity while text streams in. Reading them instead of
   * `view` keeps readers (fields, boundaries) from re-running on every chunk.
   */
  readonly parts: Pick<
    MessageView,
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
 * Creates the message runtime for one Renderer. Call during component init with the `$props()`
 * object: its fields are read live.
 */
export function createMessageState(props: RendererProps): MessageState {
  // setFieldValue(..., shouldTriggerSaveCallback = false) changes the store without saving, as
  // svelte-lang 0.4 did: the store listener's onStateUpdate is held back and the next saving write
  // sends the latest state.
  let holdSave = false;
  const onStateUpdate = (state: Record<string, unknown>) => {
    if (!holdSave) props.onStateUpdate?.(state);
  };

  // Callbacks are read when the runtime calls them, never tracked by the caller's effect.
  const runtime = createMessageRuntime(() =>
    untrack(() => ({
      onAction: props.onAction as ((event: ActionEvent) => void) | undefined,
      onStateUpdate,
      onError: props.onError,
      onParseResult: props.onParseResult,
    })),
  );

  let epoch = $state(0);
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
    void epoch;
    return runtime.evaluate(view);
  });
  const isStreaming = $derived(view.isStreaming);
  const store = $derived(view.store);
  const queryManager = $derived(view.queryManager);
  const evaluationContext = $derived(view.evaluationContext);
  const getFieldValue = $derived(view.getFieldValue);
  const setViewFieldValue = $derived(view.setFieldValue);
  const setFieldValue: MessageView["setFieldValue"] = (
    formName,
    componentType,
    name,
    value,
    shouldTriggerSaveCallback = true,
  ) => {
    holdSave = true;
    try {
      setViewFieldValue(formName, componentType, name, value, false);
    } finally {
      holdSave = false;
    }
    // One save per saving write, with the latest state (held-back writes included).
    if (shouldTriggerSaveCallback) onStateUpdate(store.getSnapshot());
  };
  const applyDefault = $derived(view.applyDefault);
  const triggerAction = $derived(view.triggerAction);
  const storeSnapshot = $derived.by(() => {
    void epoch;
    return store.getSnapshot();
  });
  const querySnapshot = $derived.by(() => {
    void epoch;
    return queryManager.getSnapshot();
  });

  onMount(() => {
    const unsubscribe = runtime.subscribe(() => {
      epoch++;
    });
    // mount bumps the epoch itself when the store changed before it (a child's set-default
    // effect runs first), as useSyncExternalStore re-reads after subscribing.
    runtime.mount(view);
    return () => {
      unsubscribe();
      runtime.unmount();
    };
  });

  // A new initialState (another message in the same Renderer) replaces the form state, as
  // svelte-lang 0.4 did: forms it does not restore are cleared, without saving.
  let initialState = untrack(() => props.initialState);
  function replaceForms(next: Record<string, unknown> | undefined) {
    holdSave = true;
    try {
      for (const key of Object.keys(store.getSnapshot())) {
        if (!key.startsWith("$") && !(next && Object.hasOwn(next, key))) store.set(key, undefined);
      }
    } finally {
      holdSave = false;
    }
  }

  // After every render whose view or epoch changed. Keyed inside: re-running is a no-op.
  $effect(() => {
    const current = view;
    void tree;
    untrack(() => {
      if (current.initialState !== initialState) {
        initialState = current.initialState;
        replaceForms(initialState);
      }
      runtime.commit(current);
    });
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
      return epoch;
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
      get setFieldValue() {
        return setFieldValue;
      },
      get applyDefault() {
        return applyDefault;
      },
      get triggerAction() {
        return triggerAction;
      },
    },
    get storeSnapshot() {
      return storeSnapshot;
    },
    get querySnapshot() {
      return querySnapshot;
    },
  };
}

const MESSAGE_CONTEXT_KEY = Symbol("openui-message");

export function setMessageState(state: MessageState): void {
  setContext(MESSAGE_CONTEXT_KEY, state);
}

/** The message runtime of the nearest Renderer (internal: element boundaries, set-default). */
export function getMessageState(): MessageState {
  const state = getContext<MessageState | undefined>(MESSAGE_CONTEXT_KEY);
  if (!state) throw new Error("OpenUI components must be rendered within a <Renderer />.");
  return state;
}
