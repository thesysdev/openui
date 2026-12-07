<script module lang="ts">
  import { z } from "zod/v4";

  export const schema = z.object({
    label: z.string(),
    value: z.string(),
    change: z.string().optional(),
    trend: z.enum(["up", "down", "neutral"]).optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const trendClass = { up: "text-green-600", down: "text-destructive", neutral: "text-muted-foreground" };
</script>

<div class="flex flex-col gap-1 rounded-lg border p-3">
  <span class="text-muted-foreground text-sm">{props.label}</span>
  <span class="text-xl font-semibold">{props.value}</span>
  {#if props.change}
    <span class="text-sm {trendClass[props.trend ?? 'neutral']}">{props.change}</span>
  {/if}
</div>
