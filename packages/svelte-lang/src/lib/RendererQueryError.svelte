<script lang="ts">
  import type { Snippet } from "svelte";
  import { getRendererQuery } from "./renderer-context.js";

  // The supplied content when queries fail; nothing without children.
  let { children }: { children?: Snippet } = $props();
  const query = getRendererQuery();
</script>

{#if query.errors.length > 0}
  {@render children?.()}
{/if}
