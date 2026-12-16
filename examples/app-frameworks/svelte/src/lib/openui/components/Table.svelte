<script module lang="ts">
  import { z } from "zod/v4";

  export const schema = z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number()]))),
    caption: z.string().optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  import * as Table from "$lib/components/ui/table";

  let { props }: ComponentRenderProps<typeof schema> = $props();
</script>

<div class="rounded-lg border">
  <Table.Root>
    {#if props.caption}
      <Table.Caption class="mb-3">{props.caption}</Table.Caption>
    {/if}
    <Table.Header>
      <Table.Row>
        {#each props.columns ?? [] as column, i (i)}
          <Table.Head>{column}</Table.Head>
        {/each}
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {#each props.rows ?? [] as row, r (r)}
        <Table.Row>
          {#each row ?? [] as cell, c (c)}
            <Table.Cell>{cell}</Table.Cell>
          {/each}
        </Table.Row>
      {/each}
    </Table.Body>
  </Table.Root>
</div>
