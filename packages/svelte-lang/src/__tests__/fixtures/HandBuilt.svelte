<script lang="ts">
  import type { Component } from "svelte";
  import { setOpenUIContext, type OpenUIContextValue } from "../../lib/index.js";

  // A component rendered under a context built by hand, with no Renderer
  let {
    Child,
    childProps,
    ctx,
  }: { Child: Component<any>; childProps: Record<string, unknown>; ctx: OpenUIContextValue } =
    $props();
  setOpenUIContext(ctx);
</script>

{#snippet renderNode(value: unknown)}{String(value)}{/snippet}
<Child props={childProps} {renderNode} />
