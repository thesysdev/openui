<script lang="ts" generics="L extends Library">
  import type { RendererProps } from "./renderer-props.js";
  import type { Library } from "./library.js";
  import RendererDefaultContent from "./RendererDefaultContent.svelte";
  import RendererRoot from "./RendererRoot.svelte";

  // Render with the default presentation, or compose slots around one shared runtime.
  let { children, ...props }: RendererProps<L> = $props();
</script>

<RendererRoot {...props}>
  {#if children}
    {@render children()}
  {:else}
    <RendererDefaultContent />
  {/if}
</RendererRoot>
