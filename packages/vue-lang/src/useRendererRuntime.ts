// The Vue glue of the lang-core renderer runtime (`@openuidev/lang-core/runtime`):
//
//   render          computed that reads the epoch (raw: never proxied)
//   subscribe       bumps the epoch from onMounted to onUnmounted
//   mount           onMounted
//   commit          watch(render output, ..., { flush: "post" }), then nextTick
//   unmount         onUnmounted
//   reportOnServer  onServerPrefetch (server rendering only)
//
// The library is fixed for a runtime's life: RendererRoot keys its message on it. The runtime
// owns every gate (streaming, bundle, generation, mounted); this file only wires its calls to
// Vue's reactivity and never branches on its state.
import type { ActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import {
  createRendererRuntime,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
  type ToolProviderInput,
} from "@openuidev/lang-core/runtime";
import {
  computed,
  nextTick,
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
  /** Keeps its identity while text streams in. */
  view: ComputedRef<RendererView>;
  /** The evaluated message; follows the props and every store or query notification. */
  tree: ComputedRef<RendererTree>;
  /** Bumped on every store or query notification. */
  epoch: Readonly<ShallowRef<number>>;
}

/** One renderer runtime for the calling component's life. Call from `setup`. */
export function useRendererRuntime(props: RendererRuntimeProps): RendererRuntimeBinding {
  const runtime = createRendererRuntime({
    library: props.library,
    initialState: () => props.initialState,
    toolProvider: () => props.toolProvider,
    // Callbacks are read live, so new callback props never re-create anything.
    callbacks: () => ({
      onAction: props.onAction,
      onStateUpdate: props.onStateUpdate,
      onError: props.onError,
      onParseResult: props.onParseResult,
    }),
  });

  const epoch = shallowRef(0);
  let stop = () => {};
  // A computed's value is never proxied, so the output keeps lang-core's raw identities.
  const out = computed(() => (void epoch.value, runtime.render(props.response, props.isStreaming)));
  const view = computed(() => out.value.view);
  const tree = computed(() => out.value.tree);

  // Client only: follow the runtime's notifications for its mounted life, then mount.
  onMounted(() => {
    stop = runtime.subscribe(() => epoch.value++);
    runtime.mount();
  });
  // After the flush's other post watchers too: the elements' set-default watchers were created
  // after this one, so they run later in the same flush; react-lang's child effects run first.
  watch(out, () => void nextTick(() => runtime.commit()), { flush: "post" });
  // Server only: onParseResult and onError once. Render first: prefetch runs before the template.
  onServerPrefetch(() => {
    void out.value;
    runtime.reportOnServer();
  });
  onUnmounted(() => {
    stop();
    runtime.unmount();
  });

  return { runtime, view, tree, epoch };
}
