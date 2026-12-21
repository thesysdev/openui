<script lang="ts">
  import { setFormNameContext, type ComponentRenderProps } from "../../lib/index.js";

  let { props, renderNode }: ComponentRenderProps<{ name: string; children: unknown[] }> = $props();
  setFormNameContext(() => props.name);
</script>

<div role="form">{@render renderNode(props.children)}</div>
