<script lang="ts">
  import { untrack, type Component } from "svelte";
  import { setOpenUIContext, type OpenUIContextValue } from "../../lib/index.js";

  // A component rendered under a context built by hand, with no Renderer
  let props: {
    Child: Component<any>;
    childProps: Record<string, unknown>;
    ctx: OpenUIContextValue;
  } = $props();
  // Set once at init, as a Renderer sets its context
  setOpenUIContext(untrack(() => props.ctx));
</script>

{#snippet renderNode(value: unknown)}{String(value)}{/snippet}
<props.Child props={props.childProps} {renderNode} />
