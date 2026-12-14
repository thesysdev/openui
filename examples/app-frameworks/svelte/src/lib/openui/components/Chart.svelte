<script module lang="ts">
  import { z } from "zod/v4";

  export const schema = z.object({
    type: z.enum(["bar", "line", "area", "pie"]),
    labels: z.array(z.string()),
    series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })),
    title: z.string().optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  import { AreaChart, BarChart, LineChart, PieChart } from "layerchart";
  import * as ChartUI from "$lib/components/ui/chart";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const color = (i: number) => `var(--chart-${(i % 5) + 1})`;
  const labels = $derived(props.labels ?? []);
  // Skip series still streaming in without a name or values
  const series = $derived((props.series ?? []).filter((s) => s?.name && Array.isArray(s.values)));

  // One row per label: { label, s0, s1, ... }
  const rows = $derived(
    labels.map((label, i) => {
      const row: Record<string, string | number> = { label };
      series.forEach((s, j) => (row[`s${j}`] = Number(s.values[i] ?? 0)));
      return row;
    }),
  );
  const seriesDefs = $derived(series.map((s, j) => ({ key: `s${j}`, label: s.name, color: color(j) })));

  // A pie shows the first series, one slice per label
  const pieRows = $derived(labels.map((label, i) => ({ label, value: Number(series[0]?.values[i] ?? 0), color: color(i) })));

  const legend = $derived(props.type === "pie" ? pieRows : seriesDefs);
  const config = $derived<ChartUI.ChartConfig>(
    Object.fromEntries(
      props.type === "pie"
        ? pieRows.map((row) => [row.label, { label: row.label, color: row.color }])
        : seriesDefs.map((s) => [s.key, { label: s.label, color: s.color }]),
    ),
  );
</script>

<figure class="flex flex-col gap-3">
  {#if props.title}
    <figcaption class="font-semibold">{props.title}</figcaption>
  {/if}
  {#if labels.length && series.length}
    <ChartUI.Container {config} class="aspect-auto h-64 w-full">
      {#if props.type === "pie"}
        <PieChart data={pieRows} key="label" value="value" c="color" cRange={pieRows.map((row) => row.color)} innerRadius={0.55}>
          {#snippet tooltip()}<ChartUI.Tooltip hideLabel />{/snippet}
        </PieChart>
      {:else if props.type === "line"}
        <LineChart data={rows} x="label" series={seriesDefs} axis grid={{ y: true, x: false }} points>
          {#snippet tooltip()}<ChartUI.Tooltip />{/snippet}
        </LineChart>
      {:else if props.type === "area"}
        <AreaChart data={rows} x="label" series={seriesDefs} axis grid={{ y: true, x: false }}>
          {#snippet tooltip()}<ChartUI.Tooltip />{/snippet}
        </AreaChart>
      {:else}
        <BarChart
          data={rows}
          x="label"
          series={seriesDefs}
          seriesLayout={seriesDefs.length > 1 ? "group" : "auto"}
          axis
          grid={{ y: true, x: false }}
          props={{ bars: { stroke: "none" } }}
        >
          {#snippet tooltip()}<ChartUI.Tooltip />{/snippet}
        </BarChart>
      {/if}
    </ChartUI.Container>
    <ul class="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
      {#each legend as item, i (i)}
        <li class="flex items-center gap-1.5">
          <span class="size-2.5 rounded-sm" style:background={item.color}></span>
          {item.label}
        </li>
      {/each}
    </ul>
  {/if}
</figure>
