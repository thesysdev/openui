<script lang="ts">
  import type { ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ label: string }> = $props();
</script>

<mark>{props.label}</mark>
