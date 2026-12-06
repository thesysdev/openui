<script lang="ts">
  import type { ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ text: string }> = $props();
</script>

<h2 class="text">{props.text}</h2>
