<script lang="ts">
  import type { ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ text: string }> = $props();
</script>

<p class="text">{props.text}</p>
