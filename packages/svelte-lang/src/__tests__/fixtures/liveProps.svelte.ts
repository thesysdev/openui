import type { RendererProps } from "../../lib/index.js";

/**
 * Renderer props whose `response` and `isStreaming` can be set without `flushSync`, so the
 * update flushes on Svelte's own schedule (testing-library's rerender always flushes).
 */
export function liveProps(
  base: Omit<RendererProps, "response" | "isStreaming">,
  initial: { response: string; isStreaming: boolean },
) {
  let response = $state.raw(initial.response);
  let isStreaming = $state.raw(initial.isStreaming);
  return {
    ...base,
    get response() {
      return response;
    },
    set response(value: string) {
      response = value;
    },
    get isStreaming() {
      return isStreaming;
    },
    set isStreaming(value: boolean) {
      isStreaming = value;
    },
  };
}
