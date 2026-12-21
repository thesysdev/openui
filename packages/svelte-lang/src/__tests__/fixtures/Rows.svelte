<script lang="ts">
  import type { ComponentRenderProps } from "../../lib/index.js";

  // Reads its rows without a null check, as a chart reading a query result does.
  let { props }: ComponentRenderProps<{ rows: number[] }> = $props();
  const text = $derived(props.rows.map(String).join(","));
</script>

<span>{text}</span>
