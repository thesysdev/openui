import { line } from "d3-shape";
import { useEffectiveAnimation } from "../hooks/core/useEffectiveAnimation";
import { MiniChartFrame } from "../shared/mini/MiniChartFrame";
import {
  MINI_POINT_RADIUS,
  type MiniChartPoint,
  miniCurves,
  miniLineGeometry,
  miniLonePoints,
} from "../shared/mini/miniChartUtils";
import { CHART_CLASS_PREFIX } from "../utils/constants";
import { toChartData } from "../utils/dataUtils";
import { useChartPalette } from "../utils/paletteUtils";
import type { MiniLineChartProps } from "./types";

const CLASS = `${CHART_CLASS_PREFIX}-mini-line-chart`;

/**
 * A compact, axis-free line sparkline: the most recent values that fit, one series, no dots.
 */
export function MiniLineChart({
  data,
  customPalette,
  variant = "natural",
  strokeWidth = 2,
  isAnimationActive = false,
  onLineClick,
  size = "100%",
  className,
  lineColor,
}: MiniLineChartProps) {
  const animate = useEffectiveAnimation(isAnimationActive);
  const [color = ""] = useChartPalette({
    customPalette: customPalette ?? (lineColor ? [lineColor] : undefined),
    themePaletteName: "lineChartPalette",
    dataLength: 1,
  });
  const curve = miniCurves[variant] ?? miniCurves.natural;
  const animated = animate ? ` ${CHART_CLASS_PREFIX}-mini-chart-mark--animated` : "";

  return (
    <MiniChartFrame chart="line" size={size} className={className} onClick={onLineClick}>
      {(width, height) => {
        const { points, x, y } = miniLineGeometry(toChartData(data), width, height);
        // A missing value leaves a gap.
        const lineD =
          line<MiniChartPoint>()
            .defined((p) => p.value !== null)
            .x((_, i) => x(i))
            .y((p) => y(p.value ?? 0))
            .curve(curve)(points) ?? "";
        // A point with no line of its own is marked with a dot.
        const lone = miniLonePoints(points);
        return (
          <>
            <path
              className={`${CLASS}-line${animated}`}
              d={lineD}
              fill="none"
              stroke={color}
              strokeWidth={strokeWidth}
            />
            {lone.map((i) => (
              <circle
                key={i}
                className={`${CLASS}-point${animated}`}
                cx={x(i)}
                cy={y(points[i]!.value ?? 0)}
                r={MINI_POINT_RADIUS}
                stroke={color}
                strokeWidth={strokeWidth}
              />
            ))}
          </>
        );
      }}
    </MiniChartFrame>
  );
}
