<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { getRendererQuery } from "./renderer-context.js";

  // Retries failed queries; disabled while loading or when nothing failed.
  let { disabled, onclick, children, ...rest }: HTMLButtonAttributes = $props();
  const query = getRendererQuery();
  const inactive = $derived(disabled || query.isLoading || query.errors.length === 0);
</script>

<button
  type="button"
  {...rest}
  disabled={inactive}
  onclick={(event) => {
    if (inactive || event.defaultPrevented) return;
    onclick?.(event);
    if (!event.defaultPrevented) query.retry();
  }}
>
  {@render children?.()}
</button>
