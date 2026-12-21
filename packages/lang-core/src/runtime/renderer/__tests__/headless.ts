/**
 * A framework-free driver for one message: the reference for ports. Test-only, not exported.
 *
 * A port does the same: getters for initialState and toolProvider, a permanent subscription that
 * renders again, render → mount (first time) or commit, and a new runtime for a new library.
 */
import type { Library } from "../../../library";
import { createRendererRuntime } from "../runtime";
import type { ToolProviderInput } from "../tools";
import type { RendererCallbacks, RendererRuntime, RendererTree, RendererView } from "../types";

/** What a message renders: the props a Renderer receives. */
export interface HeadlessInputs {
  response: string | null;
  isStreaming: boolean;
  library: Library<any, any>;
  initialState?: Record<string, unknown>;
  toolProvider?: ToolProviderInput;
}

export interface HeadlessRenderer {
  readonly runtime: RendererRuntime;
  /** Render new inputs, then mount (first time) or commit. */
  update(inputs: HeadlessInputs): RendererTree;
  view(): RendererView | null;
  tree(): RendererTree | null;
  /** Resolves after the re-render a store or query change scheduled, if any. */
  settled(): Promise<void>;
  /** Release the message. Later updates do nothing. */
  unmount(): void;
}

export function createHeadlessRenderer(
  callbacks: RendererCallbacks | (() => RendererCallbacks),
): HeadlessRenderer {
  const read = typeof callbacks === "function" ? callbacks : () => callbacks;
  let inputs: HeadlessInputs | null = null;
  let runtime: RendererRuntime | null = null;
  let library: Library<any, any> | null = null;
  let stop = () => {};
  let out: { view: RendererView; tree: RendererTree } | null = null;
  let mounted = false;
  let ended = false;
  let pending: Promise<void> | null = null;

  function schedule() {
    if (ended || pending) return;
    pending = Promise.resolve().then(() => {
      pending = null;
      if (!ended && inputs) render();
    });
  }

  // The library is fixed for a runtime's life: a new library gets a new runtime (a port keys it).
  function start(next: Library<any, any>): RendererRuntime {
    stop();
    runtime?.unmount();
    library = next;
    mounted = false;
    const created = createRendererRuntime({
      library: next,
      initialState: () => inputs?.initialState,
      toolProvider: () => inputs?.toolProvider,
      callbacks: read,
    });
    stop = created.subscribe(schedule);
    return (runtime = created);
  }

  function render(): RendererTree {
    const { response, isStreaming, library: next } = inputs!;
    const rt = library === next && runtime ? runtime : start(next);
    out = rt.render(response, isStreaming);
    if (!mounted) {
      mounted = true;
      rt.mount();
    } else {
      rt.commit();
    }
    out = rt.render(response, isStreaming);
    return out.tree;
  }

  return {
    get runtime() {
      return runtime!;
    },
    update(next) {
      if (ended) return out!.tree;
      inputs = next;
      return render();
    },
    view: () => out?.view ?? null,
    tree: () => out?.tree ?? null,
    async settled() {
      while (pending) await pending;
    },
    unmount() {
      if (ended) return;
      ended = true;
      stop();
      runtime?.unmount();
    },
  };
}
