// Browser APIs that some environments leave out: jsdom has neither
// `window.matchMedia` nor `ResizeObserver`, and the server has no `window`.
// Components reach them through these helpers, so the check lives in one place
// and a component mounts wherever the DOM does.
//
// @openuidev/react-components keeps its own copy of this file: change both together.

/**
 * `window.matchMedia(query)`, or `undefined` where it does not exist. Callers
 * treat `undefined` as "does not match" and subscribe to nothing.
 */
export const safeMatchMedia = (query: string): MediaQueryList | undefined =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(query)
    : undefined;

/**
 * Watches `element` with a `ResizeObserver` and returns the function that
 * stops watching. Where `ResizeObserver` does not exist, `onResize` never runs
 * and the returned function does nothing, so the caller keeps whatever size it
 * measured itself.
 */
export const observeResize = (element: Element, onResize: ResizeObserverCallback): (() => void) => {
  if (typeof ResizeObserver === "undefined") return () => {};

  const observer = new ResizeObserver(onResize);
  observer.observe(element);
  return () => observer.disconnect();
};
