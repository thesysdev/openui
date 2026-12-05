<script lang="ts">
  import type { Snippet } from "svelte";
  import { getRendererContext } from "./renderer-context.js";
  import Spinner from "./Spinner.svelte";

  // Query loading feedback, except while a query failure is shown.
  let { children }: { children?: Snippet } = $props();
  const renderer = getRendererContext();
</script>

{#if renderer.query.isLoading && renderer.query.errors.length === 0}
  {#if children}
    {@render children()}
  {:else if renderer.queryLoader}
    {@render renderer.queryLoader()}
  {:else}
    <Spinner />
  {/if}
{/if}
