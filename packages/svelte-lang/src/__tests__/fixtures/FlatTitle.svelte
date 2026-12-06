<script lang="ts">
  import type { ComponentProps } from "../../lib/index.js";
  import type { titleSchema } from "./flat.schema.js";

  // The schema's fields straight from $props(), with a default
  let { text, tone = "plain" }: ComponentProps<typeof titleSchema> = $props();
</script>

<h1 data-tone={tone}>{text}</h1>
