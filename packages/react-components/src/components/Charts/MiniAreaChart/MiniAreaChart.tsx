"use client";

import clsx from "clsx";
import { area, line } from "d3-shape";
import { useId } from "react";
import { useEffectiveAnimation } from "../hooks/core/useEffectiveAnimation";
import { MiniChartFrame } from "../shared/mini/MiniChartFrame";
import {
  MINI_POINT_RADIUS,
  type MiniChartPoint,
  miniCurves,
  miniLineGeometry,
  miniLonePoints,
} from "../shared/mini/miniChartUtils";
import { toChartData } from "../utils/dataUtils";
import { useChartPalette } from "../utils/paletteUtils";
import { miniAreaChartStyles, names } from "./miniAreaChart.styles";
import type { MiniAreaChartProps } from "./types";

/**
 * A compact, axis-free area sparkline: the most recent values that fit, one series, a gradient fill under a 1.5px
 * line.
 */
export function MiniAreaChart({
  data,
  customPalette,
  variant = "natural",
  opacity = 0.5,
  isAnimationActive = false,
  onAreaClick,
  size = "100%",
  className,
  areaColor,
  useGradient = true,
}: MiniAreaChartProps) {
  const styles = miniAreaChartStyles;
  const animate = useEffectiveAnimation(isAnimationActive);
  const [color = ""] = useChartPalette({
    customPalette: customPalette ?? (areaColor ? [areaColor] : undefined),
    themePaletteName: "areaChartPalette",
    dataLength: 1,
  });
  const gradientId = `${names.gradient}-${useId().replace(/:/g, "")}`;
  const curve = miniCurves[variant] ?? miniCurves.natural;
  const animated = animate && styles.animated;

  return (
    <MiniChartFrame
      chart="area"
      size={size}
      className={clsx(
        styles.root,
        names.root,
        isAnimationActive && names.isAnimationActive.true,
        className,
      )}
      svgClassName={clsx(styles.svg, names.svg)}
      onClick={onAreaClick}
    >
      {(width, height) => {
        const { points, x, y } = miniLineGeometry(toChartData(data), width, height);
        // A missing value leaves a gap.
        const areaD =
          area<MiniChartPoint>()
            .defined((p) => p.value !== null)
            .x((_, i) => x(i))
            .y0(y(0))
            .y1((p) => y(p.value ?? 0))
            .curve(curve)(points) ?? "";
        const lineD =
          line<MiniChartPoint>()
            .defined((p) => p.value !== null)
            .x((_, i) => x(i))
            .y((p) => y(p.value ?? 0))
            .curve(curve)(points) ?? "";
        return (
          <>
            {useGradient && (
              <defs className={names.defs}>
                <linearGradient
                  className={names.gradient}
                  id={gradientId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    className={names.stopStart}
                    offset="5%"
                    stopColor={color}
                    stopOpacity={0.6}
                  />
                  <stop className={names.stopEnd} offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
            )}
            <path
              className={clsx(names.area, animated)}
              d={areaD}
              fill={useGradient ? `url(#${gradientId})` : color}
              fillOpacity={useGradient ? 1 : opacity}
            />
            <path
              className={clsx(names.line, animated)}
              d={lineD}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
            />
            {/* A point with no area of its own is marked with a dot. */}
            {miniLonePoints(points).map((i) => (
              <circle
                key={i}
                className={clsx(names.point, animated)}
                cx={x(i)}
                cy={y(points[i]!.value ?? 0)}
                r={MINI_POINT_RADIUS}
                fill={useGradient ? `url(#${gradientId})` : color}
                fillOpacity={useGradient ? 1 : opacity}
                stroke={color}
                strokeWidth={1.5}
              />
            ))}
          </>
        );
      }}
    </MiniChartFrame>
  );
}
