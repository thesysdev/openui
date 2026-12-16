<script module lang="ts">
  import { z } from "zod/v4";
  import { schema as ButtonSchema } from "./Button.svelte";
  import { schema as CalloutSchema } from "./Callout.svelte";
  import { schema as CardSchema } from "./Card.svelte";
  import { schema as StatSchema } from "./Stat.svelte";

  export const schema = z.object({
    // A getter, because Card and Row hold each other
    get children() {
      return z.array(z.union([StatSchema, ButtonSchema, CardSchema, CalloutSchema]));
    },
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";

  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
</script>

<div class="flex flex-wrap gap-3 *:min-w-0 *:flex-[1_1_9rem] *:data-[openui=Button]:flex-none">
  {@render renderNode(props.children)}
</div>
