<script module lang="ts">
  import { z } from "zod/v4";
  import { schema as ButtonSchema } from "./Button.svelte";
  import { schema as CalloutSchema } from "./Callout.svelte";
  import { schema as ChartSchema } from "./Chart.svelte";
  import { schema as FormSchema } from "./Form.svelte";
  import { schema as RowSchema } from "./Row.svelte";
  import { schema as StatSchema } from "./Stat.svelte";
  import { schema as TableSchema } from "./Table.svelte";
  import { schema as TextContentSchema } from "./TextContent.svelte";

  export const schema = z.object({
    title: z.string(),
    // A getter, because Card and Row hold each other
    get children() {
      return z.array(
        z.union([
          TextContentSchema,
          CalloutSchema,
          StatSchema,
          TableSchema,
          ChartSchema,
          FormSchema,
          ButtonSchema,
          RowSchema,
        ]),
      );
    },
    description: z.string().optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  import * as Card from "$lib/components/ui/card";

  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
</script>

<Card.Root>
  <Card.Header>
    <Card.Title>{props.title}</Card.Title>
    {#if props.description}
      <Card.Description>{props.description}</Card.Description>
    {/if}
  </Card.Header>
  {#if props.children?.length}
    <Card.Content class="flex flex-col gap-4 *:data-[openui=Button]:self-start">
      {@render renderNode(props.children)}
    </Card.Content>
  {/if}
</Card.Root>
