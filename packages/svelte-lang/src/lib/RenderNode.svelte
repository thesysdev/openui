<script lang="ts">
  import type { ElementNode } from "@openuidev/lang-core";
  import { rendersSame } from "@openuidev/lang-core/runtime";
  import { getContext, onDestroy, setContext, untrack } from "svelte";
  import { getOpenUIContext } from "./context.svelte.js";
  import RenderElement, { BOUNDARIES, removals, type Rendered } from "./RenderElement.svelte";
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
  setContext(BOUNDARIES, [...(getContext<object[]>(BOUNDARIES) ?? []), owner]);
  // The key for the error of a component this element's update destroyed, whose effect cleanup
  // threw (kept until the element's inputs change), and the inputs it was reported for
  const removedOwner = {};
  let removedError: Token | null = null;

  // Svelte calls this from a task queued after the failed flush.
  function onerror(error: unknown, reset: () => void) {
    // A component inside, destroyed by this update (replaced or removed), threw from an effect
    // cleanup: the update itself is good. Report the error for that component and render the
    // update again, as React shows the update and reports the error.
    const removing = removals.get(message) ?? [];
    // The innermost: the one whose cleanup threw
    const removed = [...removing].reverse().find((r) => r.boundaries.includes(owner));
    removing.length = 0;
    if (removed) {
      removedError = untrack(() => token);
      message.runtime.setRenderError(removedOwner, { component: removed.component, error });
      lastGood = null;
      failure = null;
      queueMicrotask(reset);
      return;
    }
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

  // The error of a destroyed component is cleared once this element's inputs change.
  $effect(() => {
    const current = token;
    if (removedError && removedError !== current) {
      removedError = null;
      untrack(() => message.runtime.setRenderError(removedOwner, null));
    }
  });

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
    message.runtime.setRenderError(removedOwner, null);
  });
</script>

{#if Comp}
  <svelte:boundary {onerror}>
    <!-- One RenderElement per component, so it marks the component's destruction -->
    {#key Comp}
      <RenderElement {el} {Comp} {onattempt} {onrender} />
    {/key}
    {#snippet failed()}
      {#if lastGood}
        <!-- The last good element rendered afresh, never a copy of old DOM -->
        <RenderElement el={lastGood.el} Comp={lastGood.Comp} />
      {/if}
    {/snippet}
  </svelte:boundary>
{/if}
