import type { ChartData } from "../types";

/**
 * The hover transition shared by the polar fill shapes (pie wedge, radial bar):
 * the non-hovered `fill-opacity` dim + the hovered `filter` brightness, both
 * 200ms. One const so the two charts can't drift apart.
 */
export const POLAR_HOVER_TRANSITION = "fill-opacity 0.2s ease, filter 0.2s ease";

export function sortByValueDescending<T extends ChartData>(data: T, dataKey: string): T {
  return [...data].sort((a, b) => {
    const aVal = Number(a[dataKey]) || 0;
    const bVal = Number(b[dataKey]) || 0;
    return bVal - aVal;
  }) as T;
}

export function getSliceStyle(index: number, hoveredIndex: number | null): React.CSSProperties {
  if (hoveredIndex === null) return {};
  if (index === hoveredIndex) {
    return { fillOpacity: 1, filter: "brightness(1.08)" };
  }
  // fill-opacity, NOT opacity: the entrance keyframe's forwards fill holds
  // `opacity: 1` on these elements forever (the class is never removed), and
  // CSS-animation declarations beat inline styles even in the fill phase — an
  // opacity dim is silently dead after the entrance plays. fill-opacity isn't
  // animated, so it composes. Slices/bars are pure fills: visually identical.
  return { fillOpacity: 0.4 };
}

export function formatPercentage(value: number, total: number): string {
  if (total === 0) return "0%";
  return `${((value / total) * 100).toFixed(1)}%`;
}

export function radarAxisAngle(index: number, total: number): number {
  return (2 * Math.PI * index) / total - Math.PI / 2;
}

export function radarLabelAnchor(angle: number): "start" | "middle" | "end" {
  const EPSILON = 0.1;
  const cos = Math.cos(angle);
  if (Math.abs(cos) < EPSILON) return "middle";
  return cos > 0 ? "start" : "end";
}

/**
 * Radar series with missing values: the runs of consecutive axes that have a
 * value, going round the circle (the last axis neighbours the first). Each run
 * is a list of axis indices in drawing order. Returns `null` when every axis
 * has a value (draw the usual closed polygon) and `[]` when none has.
 */
export function radarPresentRuns(present: readonly boolean[]): number[][] | null {
  const n = present.length;
  const firstMissing = present.indexOf(false);
  if (firstMissing === -1) return null;
  const runs: number[][] = [];
  let run: number[] = [];
  // Start just after a missing axis so no run is split across the wrap.
  for (let step = 1; step <= n; step++) {
    const i = (firstMissing + step) % n;
    if (present[i]) {
      run.push(i);
    } else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs;
}
