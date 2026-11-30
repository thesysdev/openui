"use client";

import clsx from "clsx";
import type { ScaleLinear, ScalePoint } from "d3-scale";
import type { CurveFactory } from "d3-shape";
import React, { useMemo, useRef } from "react";
import type { StackedData } from "../../hooks";
import { AnimatedPath } from "../../shared/cartesian/AnimatedPath";
import {
  AREA_STRIDE,
  buildAreaD,
  buildAreaEdgeD,
  seriesCurve,
} from "../../shared/cartesian/seriesGeometry";
import { springPresets, useDataMorph, useIsomorphicLayoutEffect } from "../../shared/core/spring";
import type { ChartRow } from "../../types";
import { toChartNumber } from "../../utils/chartValue";
import { areaChartStyles, names } from "../areaChart.styles";
import { AreaChartVariant } from "../types";

interface AreaSeriesProps {
  data: ChartRow[];
  dataKeys: string[];
  xScale: ScalePoint<string>;
  yScale: ScaleLinear<number, number>;
  variant: AreaChartVariant;
  stackedData: StackedData | null;
  /** Stacked only: whether each series is drawn at each row (`stackValues`). */
  stackDrawn?: boolean[][] | null;
  categoryKey: string;
  transformedKeys: Record<string, string>;
  colors: Record<string, string>;
  chartId: string;
  isAnimationActive?: boolean;
}

/**
 * Stacked: where a band is visible. `drawn[i]` says whether this series is
 * drawn at row i. Returns the x ranges of the runs of consecutive drawn rows
 * (the band is clipped to them) and which rows get a dot: a run of one row
 * has no band of its own, so it gets a dot to stay visible.
 */
function stackedVisibility(
  drawn: boolean[],
  x: (i: number) => number,
): { runs: Array<[number, number]>; dots: boolean[] } {
  const runs: Array<[number, number]> = [];
  const dots = drawn.map(() => false);
  let start = -1;
  drawn.forEach((on, i) => {
    if (on && start < 0) start = i;
    if (start >= 0 && (!on || i === drawn.length - 1)) {
      const end = on ? i : i - 1;
      runs.push([x(start), x(end)]);
      if (start === end) dots[start] = true;
      start = -1;
    }
  });
  return { runs, dots };
}

export const AreaSeries: React.FC<AreaSeriesProps> = ({
  data,
  dataKeys,
  xScale,
  yScale,
  variant,
  stackedData,
  stackDrawn,
  categoryKey,
  transformedKeys,
  colors,
  chartId,
  isAnimationActive,
}) => {
  const curve = seriesCurve(variant);

  // Target geometry per series: flat `[x, y0, y1, yEdge]` pixel scalars (see
  // seriesGeometry.ts for the layout) + the two paths built from them. React
  // commits these as the attributes; the morph only writes BETWEEN targets.
  const seriesGeom = useMemo(() => {
    const xAt = (i: number) => xScale(String(data[i]![categoryKey])) ?? 0;
    if (stackedData) {
      // Every band is built on the SAME points, the rows where the bottom
      // series is drawn (gaps where it isn't), so each band's bottom edge is
      // exactly the top edge of the band below (same points, same curve).
      // Where a series above isn't drawn it adds nothing to the stack
      // (stackValues), so its band is zero-thick there, and it is clipped to
      // the runs where it is drawn: a gap, never a made-up total.
      return stackedData.map((series) => {
        const points = series as unknown as [number, number][];
        const values = new Float64Array(points.length * AREA_STRIDE);
        const drawn = points.map((_, i) => stackDrawn?.[i]?.[series.index] ?? true);
        const { runs, dots } = stackedVisibility(drawn, xAt);
        points.forEach((point, i) => {
          const onBase = stackDrawn?.[i]?.[0] ?? true;
          values[i * AREA_STRIDE] = xAt(i);
          values[i * AREA_STRIDE + 1] = yScale(point[0]);
          values[i * AREA_STRIDE + 2] = onBase ? yScale(point[1]) : NaN;
          // Stroke the running total after this series.
          values[i * AREA_STRIDE + 3] = onBase ? yScale(point[1]) : NaN;
        });
        return {
          key: series.key,
          values,
          dots,
          clipRuns: runs,
          areaPath: buildAreaD(values, curve),
          linePath: buildAreaEdgeD(values, curve),
        };
      });
    }
    // Not stacked: a missing value gets y1 = yEdge = NaN, which the builders
    // skip, so the area breaks there (a gap) instead of dropping to 0.
    return dataKeys.map((key) => {
      const values = new Float64Array(data.length * AREA_STRIDE);
      const present: boolean[] = [];
      data.forEach((row, i) => {
        const value = toChartNumber(row[key]);
        const y = value === null ? NaN : yScale(value);
        present[i] = value !== null;
        values[i * AREA_STRIDE] = xAt(i);
        values[i * AREA_STRIDE + 1] = yScale(0);
        values[i * AREA_STRIDE + 2] = y;
        values[i * AREA_STRIDE + 3] = y;
      });
      // A point with no value on either side has no fill or line, so it gets
      // a dot.
      return {
        key,
        values,
        dots: present.map((p, i) => p && !present[i - 1] && !present[i + 1]),
        clipRuns: null,
        areaPath: buildAreaD(values, curve),
        linePath: buildAreaEdgeD(values, curve),
      };
    });
  }, [data, dataKeys, xScale, yScale, stackedData, stackDrawn, categoryKey, curve]);

  return (
    <g className={names.areas}>
      {seriesGeom.map(({ key, values, dots, clipRuns, areaPath, linePath }) => (
        <AreaSeriesItem
          key={key}
          values={values}
          dots={dots}
          clipRuns={clipRuns}
          clipId={`clip-${chartId}-${transformedKeys[key]}`}
          areaPath={areaPath}
          linePath={linePath}
          curve={curve}
          color={colors[key] ?? "#000"}
          gradientId={`grad-${chartId}-${transformedKeys[key]}`}
          isAnimationActive={isAnimationActive}
        />
      ))}
    </g>
  );
};

/**
 * One series' fill + value-edge stroke under the spring data morph — same
 * design as LineSeriesItem (see there for the streaming rationale). ONE morph
 * drives both paths from the same scalars, so fill and stroke can never seam
 * apart mid-animation.
 */
function AreaSeriesItem({
  values,
  dots: dotMask,
  clipRuns,
  clipId,
  areaPath,
  linePath,
  curve,
  color,
  gradientId,
  isAnimationActive,
}: {
  values: Float64Array;
  /** Which points get a dot (points with no band or line of their own). */
  dots: boolean[];
  /** Stacked: the x runs where this series is drawn; fill and stroke are
   *  clipped to them. Null = no clipping. */
  clipRuns: Array<[number, number]> | null;
  clipId: string;
  areaPath: string;
  linePath: string;
  curve: CurveFactory;
  color: string;
  gradientId: string;
  isAnimationActive?: boolean;
}) {
  const styles = areaChartStyles;
  const areaRef = useRef<SVGPathElement | null>(null);
  const lineRef = useRef<SVGPathElement | null>(null);
  const dotsRef = useRef<SVGGElement | null>(null);
  const curveRef = useRef(curve);
  curveRef.current = curve;

  const aim = useDataMorph(springPresets.dataMorph, (animated) => {
    areaRef.current?.setAttribute("d", buildAreaD(animated, curveRef.current));
    lineRef.current?.setAttribute("d", buildAreaEdgeD(animated, curveRef.current));
    const dots = dotsRef.current?.children;
    if (dots) {
      const n = Math.min(dots.length, Math.floor(animated.length / AREA_STRIDE));
      for (let i = 0; i < n; i++) {
        const cy = animated[i * AREA_STRIDE + 3]!;
        if (!Number.isFinite(cy)) continue;
        const dot = dots[i] as SVGCircleElement;
        dot.setAttribute("cx", String(animated[i * AREA_STRIDE]));
        dot.setAttribute("cy", String(cy));
      }
    }
  });

  // Pre-paint so a mid-glide retarget restores the animated geometry before
  // the freshly committed target attributes can flash.
  useIsomorphicLayoutEffect(() => {
    aim(values, !isAnimationActive);
  }, [values, isAnimationActive, aim]);

  // Stacked series are clipped to where they're drawn; the 1px pad keeps the
  // 2px stroke's ends.
  const clip = clipRuns ? `url(#${clipId})` : undefined;

  return (
    <g className={names.group}>
      {clipRuns && (
        <defs>
          <clipPath id={clipId}>
            {clipRuns.map(([x0, x1], r) => (
              <rect key={r} x={x0 - 1} y={-1e5} width={x1 - x0 + 2} height={2e5} />
            ))}
          </clipPath>
        </defs>
      )}
      <path
        ref={areaRef}
        className={clsx(
          styles.areaPath,
          names.areaPath,
          isAnimationActive && [styles.areaPathAnimated, names.areaPathAnimated.true],
        )}
        d={areaPath}
        fill={`url(#${gradientId})`}
        clipPath={clip}
      />
      <AnimatedPath
        d={linePath}
        color={color}
        className={clsx(styles.areaLine, names.areaLine)}
        animatedClassName={clsx(styles.areaLineAnimated, names.areaLineAnimated.true)}
        isAnimationActive={isAnimationActive}
        pathRef={lineRef}
        clipPath={clip}
      />
      {dotMask.some(Boolean) && (
        // One circle per point keeps the morph's index → dot mapping intact.
        <g ref={dotsRef}>
          {dotMask.map((lone, i) => {
            const cy = values[i * AREA_STRIDE + 3]!;
            return (
              <circle
                key={i}
                cx={values[i * AREA_STRIDE]}
                cy={Number.isFinite(cy) ? cy : 0}
                r={3}
                fill={color}
                display={lone ? undefined : "none"}
                className={clsx(styles.dot, names.dot)}
              />
            );
          })}
        </g>
      )}
    </g>
  );
}
