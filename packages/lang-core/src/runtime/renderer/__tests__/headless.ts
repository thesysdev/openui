/**
 * A framework-free driver for one message: the reference for ports (PORTING.md). Test-only, not
 * exported.
 */
import { createRendererRuntime } from "../runtime";
import type {
  RendererCallbacks,
  RendererInputs,
  RendererRuntime,
  RendererTree,
  RendererView,
} from "../types";

export interface HeadlessRenderer {
  readonly runtime: RendererRuntime;
  /** Render new inputs: derive, evaluate, then mount (first time) or commit. */
  update(inputs: RendererInputs): RendererTree;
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
  const runtime = createRendererRuntime(read);
  let inputs: RendererInputs | null = null;
  let view: RendererView | null = null;
  let tree: RendererTree | null = null;
  let mounted = false;
  let ended = false;
  let pending: Promise<void> | null = null;

  function render(): RendererTree {
    view = runtime.derive(inputs!);
    tree = runtime.evaluate(view);
    if (!mounted) {
      mounted = true;
      runtime.mount(view);
    } else {
      runtime.commit(view);
    }
    tree = runtime.evaluate(view);
    return tree;
  }

  const unsubscribe = runtime.subscribe(() => {
    if (ended || pending) return;
    pending = Promise.resolve().then(() => {
      pending = null;
      if (!ended && inputs) render();
    });
  });

  return {
    runtime,
    update(next) {
      inputs = next;
      if (ended) return tree!;
      return render();
    },
    view: () => view,
    tree: () => tree,
    async settled() {
      while (pending) await pending;
    },
    unmount() {
      if (ended) return;
      ended = true;
      unsubscribe();
      runtime.unmount();
    },
  };
}
