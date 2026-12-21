import { scaleLinear } from "d3-scale";
import React, { useMemo } from "react";
import type { ChartRow } from "../../types";
import { resolveTickCount } from "../../utils/constants";
import type { StackGroups } from "../../utils/stackGroups";
import { measureYAxisWidth, measureYAxisWidthForTickCounts } from "../../utils/styleUtils";
import { computeYDomain, type StackOffset } from "../../utils/yDomain";
import { useCanvasContextForLabelSize } from "../core/useCanvasContextForLabelSize";
import { useHydrated } from "../core/useHydrated";

const DEFAULT_Y_AXIS_WIDTH = 40;

/**
 * Width reserved for the y-axis labels.
 *
 * The axis only ever renders the scale's `.ticks()` — a handful of "nice" round
 * numbers — so we size against exactly those, via the shared `measureYAxisWidth`
 * helper (the scatter chart already sizes this way). Measuring every raw data
 * value instead, as this hook used to, is both wasteful (O(rows × series)
 * `measureText` calls) and wrong:
 *   - `.nice()` lifts the domain, so a data max of 950 yields a top tick of
 *     "1.0K" (4 chars) — wider than the raw "950" the old code measured, so the
 *     real tick label clipped.
 *   - fractional data (e.g. 47.38) formats to a string the axis never shows.
 *
 * The domain comes from the same `computeYDomain` the rendered scale uses —
 * stacked totals and negative extents included — so the measured labels are
 * the rendered ones by construction.
 */
export const useYAxisWidth = (
  data: ChartRow[],
  dataKeys: string[],
  stacked: boolean,
  options?: {
    /**
     * The consumer's y-tick-count hint (the same `yTickCount` YAxis receives).
     * When present, YAxis renders `scale.ticks(clamped(hint))` — so measure
     * exactly that set. When absent, YAxis derives the count from the chart
     * height: see `chartHeightRange`.
     */
    tickCount?: number;
    /**
     * The lowest and highest the plot height can be. The exact height isn't
     * known at measure time (it depends on the x-axis band, which depends on
     * THIS width via `availableWidth` — circular), but its bounds are, and
     * they bound the tick count. The width fits the widest labels of every
     * count in that range: a finer tick gap adds a decimal to the labels, so
     * one fixed count under-reserves for a tall chart. Without it (and
     * without `tickCount`) d3's default tick set is measured.
     */
    chartHeightRange?: { min: number; max: number };
    /** The chart container — the measurement font's theme scope. */
    scopeRef?: React.RefObject<HTMLElement | null>;
    /** How stacked series combine — must match the rendered scale's. */
    stackOffset?: StackOffset;
    stackGroups?: StackGroups;
  },
) => {
  const {
    tickCount,
    chartHeightRange,
    scopeRef,
    stackOffset = "sign",
    stackGroups,
  } = options ?? {};
  const minChartHeight = chartHeightRange?.min;
  const maxChartHeight = chartHeightRange?.max;
  const context = useCanvasContextForLabelSize(scopeRef);
  // Hydration gate (not a window check): the server renders the default
  // width, so the hydration render must too — measuring real text here
  // mismatched the SSR'd svg width/tick positions, and React leaves
  // mismatched attributes permanently stale.
  const hydrated = useHydrated();

  const yAxisWidth = useMemo(() => {
    if (!hydrated || !data || data.length === 0 || !dataKeys.length || !context) {
      return DEFAULT_Y_AXIS_WIDTH;
    }

    // Mirror useYScale's domain + .nice() so we measure the ticks the axis
    // will render. The counts come from resolveTickCount, as YAxis's does.
    const scale = scaleLinear()
      .domain(computeYDomain(data, dataKeys, stacked, stackOffset, stackGroups))
      .nice();
    if (tickCount != null && Number.isFinite(tickCount)) {
      return measureYAxisWidth(scale.ticks(resolveTickCount(0, tickCount)), context);
    }
    if (minChartHeight == null || maxChartHeight == null) {
      return measureYAxisWidth(scale.ticks(), context);
    }
    return measureYAxisWidthForTickCounts(
      scale,
      resolveTickCount(minChartHeight),
      resolveTickCount(maxChartHeight),
      context,
    );
  }, [
    hydrated,
    data,
    dataKeys,
    stacked,
    stackOffset,
    stackGroups,
    tickCount,
    minChartHeight,
    maxChartHeight,
    context,
  ]);

  return { yAxisWidth };
};
