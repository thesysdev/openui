"use client";

import clsx from "clsx";
import { useTheme } from "../../ThemeProvider";
import { useEffectiveAnimation } from "../hooks/core/useEffectiveAnimation";
import { roundedBarPath } from "../shared/cartesian/roundedBarPath";
import { MiniChartFrame } from "../shared/mini/MiniChartFrame";
import { MINI_BAR_WIDTH, miniBarGeometry } from "../shared/mini/miniChartUtils";
import { toChartData } from "../utils/dataUtils";
import { useChartPalette } from "../utils/paletteUtils";
import { miniBarChartStyles, names } from "./miniBarChart.styles";
import type { MiniBarChartProps } from "./types";

// The thin line down each bar's middle, inset from both ends — shown only on
// bars tall enough to hold it.
const INNER_LINE_INSET = 6;
const INNER_LINE_MIN_HEIGHT = 8;

/**
 * Compact, axis-free bars: the most recent values that fit, 8px bars right-aligned, rounded outer corners, and
 * a thin inner line.
 */
export function MiniBarChart({
  data,
  customPalette,
  radius = 1,
  isAnimationActive = false,
  onBarsClick,
  size = "100%",
  className,
  barColor,
}: MiniBarChartProps) {
  const styles = miniBarChartStyles;
  const animate = useEffectiveAnimation(isAnimationActive);
  const [color = ""] = useChartPalette({
    customPalette: customPalette ?? (barColor ? [barColor] : undefined),
    themePaletteName: "barChartPalette",
    dataLength: 1,
  });
  const { mode } = useTheme();
  const innerLineColor = mode === "light" ? "rgba(255, 255, 255, 0.3)" : "rgba(0, 0, 0, 0.3)";
  const animated = animate && styles.animated;

  return (
    <MiniChartFrame
      chart="bar"
      size={size}
      className={clsx(
        styles.root,
        names.root,
        isAnimationActive && names.isAnimationActive.true,
        className,
      )}
      svgClassName={clsx(styles.svg, names.svg)}
      onClick={onBarsClick}
    >
      {(width, height) =>
        miniBarGeometry(toChartData(data), width, height).map((bar, i) =>
          bar.height > 0 ? (
            <g key={i} className={clsx(names.barGroup, animated)}>
              <path
                className={names.bar}
                d={roundedBarPath(
                  bar.x,
                  bar.y,
                  MINI_BAR_WIDTH,
                  bar.height,
                  bar.negative ? [0, 0, radius, radius] : [radius, radius, 0, 0],
                )}
                fill={color}
              />
              {bar.height >= INNER_LINE_MIN_HEIGHT && (
                <line
                  className={names.innerLine}
                  x1={bar.x + MINI_BAR_WIDTH / 2}
                  y1={bar.y + INNER_LINE_INSET}
                  x2={bar.x + MINI_BAR_WIDTH / 2}
                  y2={bar.y + bar.height - INNER_LINE_INSET}
                  stroke={innerLineColor}
                  strokeWidth={1}
                  strokeLinecap="round"
                />
              )}
            </g>
          ) : null,
        )
      }
    </MiniChartFrame>
  );
}
