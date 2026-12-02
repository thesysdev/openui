/**
 * A framework-free driver for one message: the reference for ports (PORTING.md) and a way to
 * evaluate a response without a view layer (tests, servers, tools).
 */
import {
  createMessageRuntime,
  type MessageCallbacks,
  type MessageInputs,
  type MessageRuntime,
  type MessageTree,
  type MessageView,
} from "../runtime";

export interface HeadlessMessage {
  readonly runtime: MessageRuntime;
  /** Render new inputs: derive, evaluate, then mount (first time) or commit. */
  update(inputs: MessageInputs): MessageTree;
  view(): MessageView | null;
  tree(): MessageTree | null;
  /** Resolves after the re-render a store or query change scheduled, if any. */
  settled(): Promise<void>;
  /** Release the message. Later updates do nothing. */
  unmount(): void;
}

export function createHeadlessMessage(
  callbacks: MessageCallbacks | (() => MessageCallbacks),
): HeadlessMessage {
  const read = typeof callbacks === "function" ? callbacks : () => callbacks;
  const runtime = createMessageRuntime(read);
  let inputs: MessageInputs | null = null;
  let view: MessageView | null = null;
  let tree: MessageTree | null = null;
  let mounted = false;
  let ended = false;
  let pending: Promise<void> | null = null;

  function render(): MessageTree {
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
