import type { ScaleLinear } from "d3-scale";
import { createAxisTickFormatter } from "./styleUtils";

export interface NumericXTick {
  value: number;
  x: number;
  label: string;
  anchor: "start" | "middle" | "end";
}

const TARGET_TICK_SPACING = 60;
const MIN_LABEL_GAP = 4;

/**
 * D3 treats the count as a hint. Try progressively coarser steps until the
 * formatted labels fit at their actual SVG anchors. The grid uses these same
 * positions, so changing density never moves ticks away from their gridlines.
 */
export function layoutNumericXTicks(
  scale: ScaleLinear<number, number>,
  chartWidth: number,
  context: CanvasRenderingContext2D,
  edgeAlign = false,
): NumericXTick[] {
  if (!Number.isFinite(chartWidth) || chartWidth <= 0) return [];

  const target = Math.max(2, Math.floor(chartWidth / TARGET_TICK_SPACING));
  let fallback: NumericXTick[] = [];
  for (let count = target; count >= 2; count--) {
    const values = scale.ticks(count);
    const format = createAxisTickFormatter(values);
    const ticks: NumericXTick[] = [];
    let right = -Infinity;

    for (const [index, value] of values.entries()) {
      const x = scale(value);
      // D3 can return just one tick for a count of two. With no gap to
      // infer precision from, preserve that value instead of rounding it.
      const label = values.length === 1 && Math.abs(value) < 1000 ? String(value) : format(value);
      const width = Math.ceil(context.measureText(label).width);
      let anchor: NumericXTick["anchor"] = "middle";
      if (index === 0 && (edgeAlign || x < width / 2)) anchor = "start";
      else if (index === values.length - 1 && (edgeAlign || x + width / 2 > chartWidth))
        anchor = "end";

      const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
      if (left < 0 || left + width > chartWidth || left < right + MIN_LABEL_GAP) continue;
      ticks.push({ value, x, label, anchor });
      right = left + width;
    }

    if (ticks.length === values.length && ticks.length >= 2) return ticks;
    // A very narrow chart may only fit a subset. Keep the original labels:
    // reformatting one surviving tick would lose the precision of its step.
    if (ticks.length > fallback.length) fallback = ticks;
  }
  return fallback;
}
