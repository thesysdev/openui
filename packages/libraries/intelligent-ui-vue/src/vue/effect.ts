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
  const run = (values: T) => {
    undo?.();
    undo = effect(values);
  };
  onMounted(() => {
    mounted = true;
    run(sources());
  });
  watch(
    sources,
    (values, previous) => {
      // The getter makes a new list each time, so its values are compared one by one.
      if (mounted && values.some((value, i) => !Object.is(value, previous[i]))) run(values);
    },
    { flush: "post" },
  );
  onBeforeUnmount(() => {
    mounted = false;
    undo?.();
    undo = undefined;
  });
}
