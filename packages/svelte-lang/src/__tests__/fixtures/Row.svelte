<script lang="ts">
  import type { ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ label: string }> = $props();
</script>

<tr><td>{props.label}</td></tr>
