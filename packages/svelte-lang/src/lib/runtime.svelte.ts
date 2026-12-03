/**
 * The Svelte glue over the lang-core renderer runtime (`@openuidev/lang-core/runtime`):
 *
 * | Call                   | Svelte 5                                         |
 * | ---------------------- | ------------------------------------------------ |
 * | `render`               | `$derived` that reads the epoch                  |
 * | `subscribe`            | a permanent subscription that bumps the epoch    |
 * | `mount`                | `onMount`                                        |
 * | `commit`               | `$effect`                                        |
 * | `unmount`              | `onMount` cleanup                                |
 *
 * The library is fixed for a runtime's life: RendererRoot keys this on it. Every gate (streaming,
 * bundle completeness, generation) lives in the runtime: nothing here branches on runtime state.
 * lang-core objects are never proxied (`$derived` keeps identity).
 */
import type { ActionEvent, QuerySnapshot } from "@openuidev/lang-core";
import {
  createRendererRuntime,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
} from "@openuidev/lang-core/runtime";
import { getContext, onMount, setContext, untrack } from "svelte";
import type { RendererProps } from "./index.js";

/** One rendered message: the runtime and its reactive reads. Internal: not exported. */
export interface RendererRuntimeBinding {
  readonly runtime: RendererRuntime;
  /** Keeps its identity while text streams in. */
  readonly view: RendererView;
  readonly tree: RendererTree;
  /** Changes on every store or query notification: read it to track them. */
  readonly epoch: number;
  readonly storeSnapshot: Record<string, unknown>;
  readonly querySnapshot: QuerySnapshot;
}

/**
 * Creates the renderer runtime for one Renderer. Call during component init with the `$props()`
 * object: its fields are read live, except `library`.
 */
export function useRendererRuntime(props: RendererProps): RendererRuntimeBinding {
  const runtime = createRendererRuntime({
    library: props.library,
    initialState: () => props.initialState,
    toolProvider: () => props.toolProvider,
    // Callbacks are read when the runtime calls them, never tracked by the caller's effect.
    callbacks: () =>
      untrack(() => ({
        onAction: props.onAction as ((event: ActionEvent) => void) | undefined,
        onStateUpdate: props.onStateUpdate,
        onError: props.onError,
        onParseResult: props.onParseResult,
      })),
  });

  // Never paused (unlike createSubscriber): element boundaries compare epochs, so no bump may be
  // missed. Released with the runtime.
  let epoch = $state(0);
  const stop = runtime.subscribe(() => epoch++);
  const out = $derived.by(() => {
    void epoch;
    return runtime.render(props.response, props.isStreaming ?? false);
  });
  const view = $derived(out.view);
  const tree = $derived(out.tree);
  const storeSnapshot = $derived.by(() => {
    void epoch;
    return view.store.getSnapshot();
  });
  const querySnapshot = $derived.by(() => {
    void epoch;
    return view.queryManager.getSnapshot();
  });

  onMount(() => {
    // mount notifies when the store changed before it (a child's set-default effect runs first),
    // as useSyncExternalStore re-reads after subscribing.
    runtime.mount();
    return () => {
      stop();
      runtime.unmount();
    };
  });

  // After every render whose output changed. Keyed inside: re-running is a no-op.
  $effect(() => {
    void out;
    untrack(() => runtime.commit());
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
    get storeSnapshot() {
      return storeSnapshot;
    },
    get querySnapshot() {
      return querySnapshot;
    },
  };
}

const RUNTIME_CONTEXT_KEY = Symbol("openui-renderer-runtime");

export function setRendererRuntime(state: RendererRuntimeBinding): void {
  setContext(RUNTIME_CONTEXT_KEY, state);
}

/** The renderer runtime of the nearest Renderer (internal: element boundaries, set-default). */
export function getRendererRuntime(): RendererRuntimeBinding {
  const state = getContext<RendererRuntimeBinding | undefined>(RUNTIME_CONTEXT_KEY);
  if (!state) throw new Error("OpenUI components must be rendered within a <Renderer />.");
  return state;
}
