import { isPlatformServer } from "@angular/common";
import {
  afterNextRender,
  computed,
  DestroyRef,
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
  type RendererCallbacks,
  type RendererInputs,
  type RendererRuntime,
  type RendererTree,
  type RendererView,
} from "@openuidev/lang-core/runtime";

/** One message's runtime bridged into Angular signals (PORTING.md timing table, Angular column). */
export interface RendererRuntimeRef {
  readonly runtime: RendererRuntime;
  /** `derive` of the current inputs. */
  readonly view: Signal<RendererView>;
  /** `evaluate(view)`; re-runs when the view or the epoch (store and query changes) changes. */
  readonly tree: Signal<RendererTree>;
  /** Store and query notifications. */
  readonly epoch: Signal<number>;
}

/**
 * Call in an injection context (a Renderer's constructor). The timing table:
 * - `derive`: `computed` over the inputs;
 * - `evaluate(view)`: `computed` that reads the epoch;
 * - `mount`: `afterNextRender` (mount also commits);
 * - `commit`: an `effect` on view and epoch that schedules `afterNextRender(commit)`;
 * - `unmount`: `DestroyRef.onDestroy`;
 * - server only: `reportOnServer` once, from the first effect run (nothing is mounted there).
 * The glue never branches on runtime state: every gate is inside the runtime.
 */
export function injectRendererRuntime(
  inputs: () => RendererInputs,
  callbacks: () => RendererCallbacks,
): RendererRuntimeRef {
  const injector = inject(Injector);
  const runtime = createRendererRuntime(callbacks);
  const epoch = signal(runtime.epoch());
  const stopEpoch = runtime.subscribe(() => epoch.set(runtime.epoch()));

  const view = computed(() => runtime.derive(inputs()));
  const tree = computed(() => {
    epoch();
    return runtime.evaluate(view());
  });

  afterNextRender(() => runtime.mount(untracked(view)), { injector });
  // Server only: (parseResult) and (error) once, as 0.4's ngOnChanges delivered them.
  if (isPlatformServer(inject(PLATFORM_ID))) {
    let reported = false;
    effect(() => {
      const current = view();
      if (reported) return;
      reported = true;
      untracked(() => runtime.reportOnServer(current));
    });
  }
  effect(() => {
    view();
    epoch();
    // Commit what is current after the render (several schedules in one tick commit once each;
    // commit is keyed, so the repeats are no-ops).
    afterNextRender(() => runtime.commit(untracked(view)), { injector });
  });

  inject(DestroyRef).onDestroy(() => {
    stopEpoch();
    runtime.unmount();
  });

  return { runtime, view, tree, epoch: epoch.asReadonly() };
}
