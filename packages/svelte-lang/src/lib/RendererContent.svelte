<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { getRendererContext } from "./renderer-context.js";
  import RenderNode from "./RenderNode.svelte";

  // Generated content; mounted components stay mounted while queries load or fail.
  let { hidden, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, "children"> = $props();
  const renderer = getRendererContext();
</script>

{#if renderer.root}
  <div
    {...rest}
    aria-busy={renderer.query.isLoading}
    hidden={hidden || renderer.query.errors.length > 0}
    style:opacity={renderer.query.isLoading ? 0.7 : 1}
    style:transition="opacity 0.2s ease"
  >
    <RenderNode node={renderer.root} />
  </div>
{/if}
