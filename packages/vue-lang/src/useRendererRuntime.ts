// The Vue glue of the lang-core renderer runtime (lang-core runtime/PORTING.md, timing table):
//
//   derive    computed (raw: never proxied)
//   evaluate  computed that reads the epoch
//   mount     onMounted
//   commit    watch([view, epoch], ..., { flush: "post" })
//   unmount   onUnmounted
//   reportOnServer  onServerPrefetch (server rendering only)
//
// The runtime owns every gate (streaming, bundle, generation, mounted); this file only wires
// its calls to Vue's reactivity and never branches on its state.
import type { ActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import {
  createRendererRuntime,
  type RendererCallbacks,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
  type ToolProviderInput,
} from "@openuidev/lang-core/runtime";
import {
  computed,
  onMounted,
  onServerPrefetch,
  onUnmounted,
  shallowRef,
  watch,
  type ComputedRef,
  type ShallowRef,
} from "vue";
import type { Library } from "./library.js";

/** The Renderer props the runtime reads (a Vue props object, so reads are tracked). */
export interface RendererRuntimeProps {
  response: string | null;
  library: Library;
  isStreaming: boolean;
  initialState?: Record<string, any>;
  toolProvider?: ToolProviderInput | null;
  onAction?: (event: ActionEvent) => void;
  onStateUpdate?: (state: Record<string, unknown>) => void;
  onError?: (errors: OpenUIError[]) => void;
  onParseResult?: (result: ParseResult | null) => void;
}

export interface RendererRuntimeBinding {
  runtime: RendererRuntime;
  /** The derived view of the current props. */
  view: ComputedRef<RendererView>;
  /** The evaluated message; follows the props and every store or query notification. */
  tree: ComputedRef<RendererTree>;
  /** Bumped on every store or query notification. */
  epoch: Readonly<ShallowRef<number>>;
}

/** One renderer runtime for the calling component's life. Call from `setup`. */
export function useRendererRuntime(props: RendererRuntimeProps): RendererRuntimeBinding {
  // Callbacks are read live, so new callback props never re-create anything.
  const callbacks = (): RendererCallbacks => ({
    onAction: props.onAction,
    onStateUpdate: props.onStateUpdate,
    onError: props.onError,
    onParseResult: props.onParseResult,
  });
  const runtime = createRendererRuntime(callbacks);

  const epoch = shallowRef(runtime.epoch());
  let stopEpoch = () => {};

  // A computed's value is never proxied, so the view keeps lang-core's raw identities.
  const view = computed(() =>
    runtime.derive({
      response: props.response,
      isStreaming: props.isStreaming,
      library: props.library,
      initialState: props.initialState,
      toolProvider: props.toolProvider,
    }),
  );

  const tree = computed(() => {
    void epoch.value;
    return runtime.evaluate(view.value);
  });

  // Client only: follow the epoch for the runtime's mounted life, then mount.
  onMounted(() => {
    stopEpoch = runtime.subscribe(() => {
      epoch.value = runtime.epoch();
    });
    runtime.mount(view.value);
  });
  watch([view, epoch], () => runtime.commit(view.value), { flush: "post" });
  // Server only: onParseResult and onError once, as 0.4's watchers delivered them.
  onServerPrefetch(() => runtime.reportOnServer(view.value));
  onUnmounted(() => {
    stopEpoch();
    runtime.unmount();
  });

  return { runtime, view, tree, epoch };
}
