<script lang="ts">
  import { getRendererContext } from "./renderer-context.js";
  import RenderNode from "./RenderNode.svelte";
  import Spinner from "./Spinner.svelte";

  // What `Renderer` shows without children, to compose with your own. No wrapper element, so a
  // root that renders table rows or list items can sit directly in the host's markup.
  const renderer = getRendererContext();
</script>

{#if renderer.root}
  {#if renderer.query.isLoading}{#if renderer.queryLoader}{@render renderer.queryLoader()}{:else}<Spinner
      />{/if}{/if}<RenderNode node={renderer.root} />
{/if}
