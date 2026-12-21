import { isPlatformServer } from "@angular/common";
import {
  afterNextRender,
  computed,
  effect,
  inject,
  Injector,
  PLATFORM_ID,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  createRendererRuntime,
  type RendererOptions,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
} from "@openuidev/lang-core/runtime";
import { assertInjectionContext } from "./assert-injection-context";
import type { Library } from "./library";

/** One message's runtime bridged into Angular signals; null while there is no library. */
export interface RendererRuntimeBinding {
  readonly runtime: Signal<RendererRuntime | null>;
  /** Keeps its identity while text streams in. */
  readonly view: Signal<RendererView | null>;
  /** Re-evaluates on every store and query notification (the epoch). */
  readonly tree: Signal<RendererTree | null>;
  /** Store and query notifications. */
  readonly epoch: Signal<number>;
}

/** What the runtime reads; signals are read live. */
export interface RendererRuntimeInputs extends Omit<RendererOptions, "library"> {
  library: () => Library | null;
  response: () => string | null;
  isStreaming: () => boolean;
}

/**
 * Call in an injection context (a Renderer's constructor). The timing table:
 * - the runtime: a `computed` over the library, created once there is one (a new library starts
 *   a new message);
 * - `subscribe`, `mount` (`afterNextRender`) and `unmount`: an effect per runtime and its cleanup;
 * - `render`: a `computed` that reads the epoch;
 * - `commit`: an `effect` on the render output that schedules `afterNextRender(commit)`;
 * - server only: `reportOnServer` once, from the first effect run with a render.
 * The glue never branches on runtime state: every gate is inside the runtime.
 */
export function injectRendererRuntime(inputs: RendererRuntimeInputs): RendererRuntimeBinding {
  assertInjectionContext(injectRendererRuntime);
  const injector = inject(Injector);
  const { library: libraryIn, response, isStreaming, ...options } = inputs;
  const runtime = computed(() => {
    const library = libraryIn();
    return library ? createRendererRuntime({ ...options, library }) : null;
  });
  const epoch = signal(0);

  effect((onCleanup) => {
    const rt = runtime();
    if (!rt) return;
    let alive = true;
    const stop = rt.subscribe(() => epoch.update((n) => n + 1));
    afterNextRender(() => alive && rt.mount(), { injector });
    onCleanup(() => {
      alive = false;
      stop();
      rt.unmount();
    });
  });

  const out = computed(() => {
    epoch();
    return runtime()?.render(response(), isStreaming()) ?? null;
  });
  // Commit what is current after the render (several schedules in one tick commit once each;
  // commit is keyed, so the repeats are no-ops).
  effect(() => {
    out();
    afterNextRender(() => untracked(runtime)?.commit(), { injector });
  });
  // Server only: (parseResult) and (error) once, as 0.4's ngOnChanges delivered them.
  if (isPlatformServer(inject(PLATFORM_ID))) {
    let reported = false;
    effect(() => {
      if (!out() || reported) return;
      reported = true;
      untracked(runtime)!.reportOnServer();
    });
  }

  return {
    runtime,
    view: computed(() => out()?.view ?? null),
    tree: computed(() => out()?.tree ?? null),
    epoch: epoch.asReadonly(),
  };
}
