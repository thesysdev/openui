<script setup lang="ts">
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import { Chart as ChartJS, registerables, type ChartConfiguration } from "chart.js";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ChartSchema } from "./definitions";

ChartJS.register(...registerables);

const p = defineProps<ComponentRenderProps<typeof ChartSchema>>();
const canvas = ref<HTMLCanvasElement>();
let chart: ChartJS | null = null;

// Chart.js cannot parse oklch(): resolve a CSS color to rgba() through a 1x1 canvas.
function cssColor(expression: string, alpha = 1): string {
  const el = document.createElement("span");
  el.style.color = expression;
  document.body.appendChild(el);
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = getComputedStyle(el).color;
  el.remove();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a = 255] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${(a / 255) * alpha})`;
}

function buildConfig(): ChartConfiguration {
  const type = p.props.type ?? "bar";
  const labels = p.props.labels ?? [];
  const colors = [1, 2, 3, 4, 5].map((i) => cssColor(`var(--chart-${i})`));
  const muted = cssColor("var(--muted-foreground)");
  const grid = cssColor("var(--border)");
  // A pie shows the first series, one slice per label.
  const series = type === "pie" ? (p.props.series ?? []).slice(0, 1) : (p.props.series ?? []);
  const datasets = series.map((s, i) => {
    const color = colors[i % colors.length];
    if (type === "pie") {
      return {
        label: s.name,
        data: s.values,
        backgroundColor: labels.map((_, j) => colors[j % colors.length]),
      };
    }
    return {
      label: s.name,
      data: s.values,
      borderColor: color,
      backgroundColor: type === "area" ? cssColor(`var(--chart-${(i % 5) + 1})`, 0.2) : color,
      fill: type === "area",
      tension: 0.35,
    };
  });
  const axis = { grid: { color: grid }, ticks: { color: muted } };
  return {
    type: type === "area" ? "line" : type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: muted } } },
      scales: type === "pie" ? {} : { x: axis, y: { ...axis, beginAtZero: true } },
    },
  } as ChartConfiguration;
}

function render() {
  chart?.destroy();
  if (canvas.value) chart = new ChartJS(canvas.value, buildConfig());
}

onMounted(render);
// While the answer streams, values arrive a few at a time: update in place.
watch(
  () => p.props,
  () => {
    const next = buildConfig();
    if (!chart || (chart.config as ChartConfiguration).type !== next.type) return render();
    chart.data = next.data;
    chart.update();
  },
  { deep: true },
);
onBeforeUnmount(() => chart?.destroy());
</script>

<template>
  <figure class="flex min-w-0 flex-col gap-2">
    <figcaption v-if="p.props.title" class="font-medium">{{ p.props.title }}</figcaption>
    <div class="relative h-72 w-full">
      <canvas ref="canvas" role="img" :aria-label="p.props.title ?? 'Chart'" />
    </div>
  </figure>
</template>
