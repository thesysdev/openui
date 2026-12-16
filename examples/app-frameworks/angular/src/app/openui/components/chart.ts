import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  effect,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { defineComponent } from "@openuidev/angular-lang";
import { Chart as ChartJS, registerables } from "chart.js";
import type { z } from "zod/v4";
import { definitions, type ChartSchema } from "../definitions";

ChartJS.register(...registerables);

/** A theme variable as rgb(), since Chart.js does not parse oklch(). */
function cssColor(name: string, alpha = 1): string {
  const context = document.createElement("canvas").getContext("2d")!;
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name);
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

@Component({
  selector: "openui-chart",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (props().title) {
      <h4 class="font-medium">{{ props().title }}</h4>
    }
    <div class="relative h-64">
      <canvas #canvas></canvas>
    </div>
  `,
})
export class ChartView {
  readonly props = input.required<z.infer<typeof ChartSchema>>();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>("canvas");
  private chart?: ChartJS;

  constructor() {
    effect(() => {
      const { type, labels = [], series = [] } = this.props();
      const colors = [1, 2, 3, 4, 5].map((i) => `--chart-${i}`);
      const color = (i: number, alpha = 1) => cssColor(colors[i % colors.length], alpha);
      const datasets =
        type === "pie"
          ? series.slice(0, 1).map((s) => ({
              label: s.name,
              data: s.values ?? [],
              backgroundColor: labels.map((_, i) => color(i)),
            }))
          : (series ?? []).map((s, i) => ({
              label: s.name,
              data: s.values ?? [],
              borderColor: color(i),
              backgroundColor: color(i, type === "area" ? 0.2 : 1),
              fill: type === "area",
            }));
      const text = cssColor("--muted-foreground");
      this.chart?.destroy();
      this.chart = new ChartJS(this.canvas().nativeElement, {
        type: type === "pie" ? "pie" : type === "bar" ? "bar" : "line",
        data: { labels, datasets },
        options: {
          animation: false,
          maintainAspectRatio: false,
          color: text,
          scales:
            type === "pie" ? {} : { x: { ticks: { color: text } }, y: { ticks: { color: text } } },
        },
      });
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }
}

export const Chart = defineComponent({ ...definitions.Chart, component: ChartView });
