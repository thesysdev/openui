<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { ComponentRenderProps } from "../../lib/index.js";
  import { probes } from "./probes.js";

  let { props, renderNode }: ComponentRenderProps<{ label?: string; children?: unknown[] }> =
    $props();

  // A render is a new props object (the memo keeps the old one for an unchanged element)
  $effect.pre(() => {
    const label = props.label ?? "";
    untrack(() => (probes.renders[label] = (probes.renders[label] ?? 0) + 1));
  });
  onMount(() => {
    probes.mounts++;
    return () => probes.unmounts++;
  });
</script>

<div data-label={props.label}>{props.label}{@render renderNode(props.children)}</div>
