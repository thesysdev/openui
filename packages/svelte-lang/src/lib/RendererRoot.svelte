<script lang="ts" generics="L extends Library">
  import type { RendererProps } from "./renderer-props.js";
  import type { Library } from "./library.js";
  import RendererMessage from "./RendererMessage.svelte";

  let props: RendererProps<L> = $props();
</script>

<!-- A runtime is created for one library: a new library starts a new message. -->
{#key props.library}
  <RendererMessage {...props} />
{/key}
