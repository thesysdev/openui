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
import type { RendererProps } from "./renderer-props.js";

/**
 * One rendered message: the runtime and its reactive reads. Internal: not exported. Create it
 * during component init with the `$props()` object: its fields are read live, except `library`.
 */
export class RendererRuntimeBinding {
  readonly runtime: RendererRuntime;
  readonly #props: RendererProps;
  // Never paused (unlike createSubscriber): element boundaries compare epochs, so no bump may be
  // missed. Released with the runtime.
  #epoch = $state(0);
  #out = $derived.by(() => {
    void this.#epoch;
    return this.runtime.render(this.#props.response, this.#props.isStreaming ?? false);
  });
  /** Keeps its identity while text streams in. */
  readonly view: RendererView = $derived(this.#out.view);
  readonly tree: RendererTree = $derived(this.#out.tree);
  readonly storeSnapshot: Record<string, unknown> = $derived.by(() => {
    void this.#epoch;
    return this.view.store.getSnapshot();
  });
  readonly querySnapshot: QuerySnapshot = $derived.by(() => {
    void this.#epoch;
    return this.view.queryManager.getSnapshot();
  });

  constructor(props: RendererProps) {
    this.#props = props;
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
    this.runtime = runtime;
    const stop = runtime.subscribe(() => this.#epoch++);

    onMount(() => {
      // mount notifies when the store changed before it (a child's set-default effect runs
      // first), as useSyncExternalStore re-reads after subscribing.
      runtime.mount();
      return () => {
        stop();
        runtime.unmount();
      };
    });

    // After every render whose output changed. Keyed inside: re-running is a no-op.
    $effect(() => {
      void this.#out;
      untrack(() => runtime.commit());
    });
  }

  /** Changes on every store or query notification: read it to track them. */
  get epoch(): number {
    return this.#epoch;
  }
}

const RUNTIME_CONTEXT_KEY = Symbol("openui-renderer-runtime");

export function setRendererRuntime(state: RendererRuntimeBinding): void {
  setContext(RUNTIME_CONTEXT_KEY, state);
}

/** The renderer runtime of the nearest Renderer, if any (internal: element boundaries, set-default). */
export function findRendererRuntime(): RendererRuntimeBinding | undefined {
  return getContext<RendererRuntimeBinding | undefined>(RUNTIME_CONTEXT_KEY);
}

/** As findRendererRuntime, and throws outside a Renderer. */
export function getRendererRuntime(): RendererRuntimeBinding {
  const state = findRendererRuntime();
  if (!state) throw new Error("OpenUI components must be rendered within a <Renderer />.");
  return state;
}
