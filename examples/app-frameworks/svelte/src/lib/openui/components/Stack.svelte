<script module lang="ts">
  import { z } from "zod/v4";
  import { schema as ButtonSchema } from "./Button.svelte";
  import { schema as CalloutSchema } from "./Callout.svelte";
  import { schema as CardSchema } from "./Card.svelte";
  import { schema as ChartSchema } from "./Chart.svelte";
  import { schema as FormSchema } from "./Form.svelte";
  import { schema as RowSchema } from "./Row.svelte";
  import { schema as StatSchema } from "./Stat.svelte";
  import { schema as TableSchema } from "./Table.svelte";
  import { schema as TextContentSchema } from "./TextContent.svelte";

  export const schema = z.object({
    children: z.array(
      z.union([
        CardSchema,
        RowSchema,
        TextContentSchema,
        CalloutSchema,
        StatSchema,
        TableSchema,
        ChartSchema,
        FormSchema,
        ButtonSchema,
      ]),
    ),
    gap: z.enum(["sm", "md", "lg"]).optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";

  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();

  const gaps = { sm: "gap-2", md: "gap-4", lg: "gap-6" } as const;
</script>

<div class="flex flex-col *:data-[openui=Button]:self-start {gaps[props.gap ?? 'md']}">
  {@render renderNode(props.children)}
</div>
