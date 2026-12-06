<script lang="ts">
  import type { ComponentProps } from "../../lib/index.js";
  import type { stackSchema } from "./flat.schema.js";

  let { children, renderNode }: ComponentProps<typeof stackSchema> = $props();
</script>

<section>{@render renderNode(children)}</section>
