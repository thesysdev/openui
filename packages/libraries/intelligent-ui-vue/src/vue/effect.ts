import { onBeforeUnmount, onMounted, watch } from "vue";

type Cleanup = (() => void) | void;

/**
 * Runs `effect` on the page: once mounted, and again whenever a value in `sources` has changed and
 * the page shows it. What it returns undoes it, before the next run and on unmount. `onMounted`
 * alone would miss what arrives later, such as a label that is still streaming in.
 */
export function usePageEffect<T extends readonly unknown[]>(
  sources: () => T,
  effect: (values: T) => Cleanup,
) {
  let undo: Cleanup;
  let mounted = false;
  let last: T;
  const run = (values: T) => {
    last = values;
    undo?.();
    undo = effect(values);
  };
  onMounted(() => {
    mounted = true;
    run(sources());
  });
  watch(
    sources,
    (values) => {
      // The getter makes a new list each time, so its values are compared one by one: with those of
      // the last run, because the watcher's own are from before the first drawing.
      if (mounted && values.some((value, i) => !Object.is(value, last[i]))) run(values);
    },
    { flush: "post" },
  );
  onBeforeUnmount(() => {
    mounted = false;
    undo?.();
    undo = undefined;
  });
}
