<script lang="ts">
  import { getRendererContext } from "./renderer-context.js";
  import RenderNode from "./RenderNode.svelte";
  import Spinner from "./Spinner.svelte";

  // What `Renderer` shows without children, to compose with your own. Same markup as react-lang:
  // the positioned wrapper anchors the spinner to the renderer.
  const renderer = getRendererContext();
</script>

{#if renderer.root}
  <div aria-busy={renderer.query.isLoading} style="position: relative;">
    {#if renderer.query.isLoading}
      {#if renderer.queryLoader}{@render renderer.queryLoader()}{:else}<Spinner />{/if}
    {/if}<div style:opacity={renderer.query.isLoading ? 0.7 : 1} style:transition="opacity 0.2s ease">
      <RenderNode node={renderer.root} />
    </div>
  </div>
{/if}
