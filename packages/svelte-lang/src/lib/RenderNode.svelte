<script lang="ts">
  import type { ElementNode } from "@openuidev/lang-core";
  import { rendersSame } from "@openuidev/lang-core/runtime";
  import { onDestroy, untrack } from "svelte";
  import { getOpenUIContext } from "./context.svelte.js";
  import RenderElement, { type Rendered } from "./RenderElement.svelte";
  import { getMessageState } from "./runtime.svelte.js";

  let { node }: { node: ElementNode } = $props();

  const ctx = getOpenUIContext();
  const message = getMessageState();

  // Memo: an element a chunk leaves unchanged keeps its previous node object, so nothing
  // below re-renders (React.memo with rendersSame in react-lang).
  let previous: ElementNode | undefined;
  const el = $derived.by(() => {
    if (previous && rendersSame(previous, node)) return previous;
    previous = node;
    return node;
  });
  const Comp = $derived(
    Object.hasOwn(ctx.library.components, el.typeName)
      ? ctx.library.components[el.typeName]?.component
      : undefined,
  );

  // Error boundary (PORTING.md section 4, react-lang's ElementErrorBoundary). A render attempt
  // is keyed by what React would render again on: the element, its component, the streaming
  // flag and the epoch (store and query changes).
  const token = $derived({ el, Comp, streaming: message.parts.isStreaming, epoch: message.epoch });
  type Token = typeof token;

  // The token of the latest render attempt, recorded by the RenderElement that renders it.
  let attempt: Token;
  let lastGood: Rendered | null = $state.raw(null);
  let failure: { token: Token; reset: () => void } | null = $state.raw(null);
  // This boundary's key for its render error
  const owner = {};

  // Svelte calls this from a task queued after the failed flush.
  function onerror(error: unknown, reset: () => void) {
    const failed = attempt;
    // The fallback threw too, with nothing changed: show nothing instead of retrying it.
    if (failure && failure.token === failed) lastGood = null;
    // A previous report is replaced: the runtime ignores a report while streaming, so a
    // failure during the stream leaves no error behind.
    message.runtime.clearRenderError(owner);
    // Report only a failure of the current inputs: when they changed since the attempt, the
    // effect below retries instead (React would render again before reporting).
    if (failed === untrack(() => token)) {
      const detail = error instanceof Error ? error.message : String(error);
      message.runtime.reportRenderError(
        {
          source: "runtime",
          code: "render-error",
          component: failed.el.typeName,
          message: `Component ${failed.el.typeName} render failed: ${detail}`,
        },
        owner,
      );
    }
    failure = { token: failed, reset };
  }

  // Retry once anything the failed render depended on has changed. Without a component the
  // boundary is gone ({#if Comp}): forget its failure and its error instead.
  $effect(() => {
    if (!Comp) {
      failure = null;
      untrack(() => message.runtime.clearRenderError(owner));
    } else if (failure && failure.token !== token) {
      const { reset } = failure;
      failure = null;
      untrack(reset);
    }
  });

  // After every successful render, including a recovery: the last good element, and no error.
  function onrender(rendered: Rendered) {
    lastGood = rendered;
    message.runtime.clearRenderError(owner);
  }

  onDestroy(() => {
    failure = null;
    message.runtime.clearRenderError(owner);
  });
</script>

{#if Comp}
  <svelte:boundary {onerror}>
    <RenderElement {el} {Comp} {token} onattempt={(t) => (attempt = t as Token)} {onrender} />
    {#snippet failed()}
      {#if lastGood}
        <!-- The last good element rendered afresh, never a copy of old DOM -->
        <RenderElement el={lastGood.el} Comp={lastGood.Comp} />
      {/if}
    {/snippet}
  </svelte:boundary>
{/if}
