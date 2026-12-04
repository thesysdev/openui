<script lang="ts">
  import type { ElementNode } from "@openuidev/lang-core";
  import { rendersSame } from "@openuidev/lang-core/runtime";
  import { onDestroy, untrack } from "svelte";
  import { getOpenUIContext } from "./context.svelte.js";
  import RenderElement, { type Rendered } from "./RenderElement.svelte";
  import { getRendererRuntime } from "./runtime.svelte.js";

  let { node }: { node: ElementNode } = $props();

  const ctx = getOpenUIContext();
  const message = getRendererRuntime();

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

  // Error boundary (react-lang's ElementErrorBoundary). A render attempt
  // is keyed by what React would render again on: the element, its component, the streaming
  // flag and the epoch (store and query changes).
  const token = $derived({ el, Comp, streaming: message.view.isStreaming, epoch: message.epoch });
  type Token = typeof token;

  // The token of the latest render attempt, recorded by the element below before it renders.
  // A failed element does not render, so a change that arrives before Svelte's queued onerror
  // is not taken for the attempt that failed.
  let attempt: Token;
  const onattempt = () => {
    attempt = untrack(() => token);
  };
  let lastGood: Rendered | null = $state.raw(null);
  let failure: { token: Token; reset: () => void } | null = $state.raw(null);
  // This boundary's key for its render error
  const owner = {};

  // Svelte calls this from a task queued after the failed flush.
  function onerror(error: unknown, reset: () => void) {
    const failed = attempt;
    // The fallback threw too, with nothing changed: show nothing instead of retrying it.
    if (failure && failure.token === failed) lastGood = null;
    // Report only a failure of the current inputs: when they changed since the attempt, the
    // effect below retries instead (React would render again before reporting). The runtime
    // ignores a report while streaming, so a failure during the stream leaves no error behind.
    message.runtime.setRenderError(
      owner,
      failed === untrack(() => token) ? { component: failed.el.typeName, error } : null,
    );
    failure = { token: failed, reset };
  }

  // Retry once anything the failed render depended on has changed. Without a component the
  // boundary is gone ({#if Comp}): forget its failure and its error instead.
  $effect(() => {
    if (!Comp) {
      failure = null;
      untrack(() => message.runtime.setRenderError(owner, null));
    } else if (failure && failure.token !== token) {
      const { reset } = failure;
      failure = null;
      untrack(reset);
    }
  });

  // After every successful render, including a recovery: the last good element, and no error.
  function onrender(rendered: Rendered) {
    lastGood = rendered;
    message.runtime.setRenderError(owner, null);
  }

  onDestroy(() => {
    failure = null;
    message.runtime.setRenderError(owner, null);
  });
</script>

{#if Comp}
  <svelte:boundary {onerror}>
    <RenderElement {el} {Comp} {onattempt} {onrender} />
    {#snippet failed()}
      {#if lastGood}
        <!-- The last good element rendered afresh, never a copy of old DOM -->
        <RenderElement el={lastGood.el} Comp={lastGood.Comp} />
      {/if}
    {/snippet}
  </svelte:boundary>
{/if}
