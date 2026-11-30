import type { ScaleLinear } from "d3-scale";

import { FadeFollower } from "../../shared/core/spring";
import type { ChartData } from "../../types";
import { toChartNumber } from "../../utils/chartValue";
import { CHART_CLASS_PREFIX } from "../../utils/constants";
import { entranceProps } from "../../utils/entranceUtils";
import { radarAxisAngle, radarPresentRuns } from "../../utils/polarUtils";

interface RadarSeriesProps<T extends ChartData> {
  data: T;
  dataKeys: string[];
  catKey: string;
  radialScale: ScaleLinear<number, number>;
  numAxes: number;
  colorMap: Record<string, string>;
  fillOpacity: number;
  showDots: boolean;
  dotRadius: number;
  hoveredIndex: number | null;
  /** Pre-folded "animation on AND not printing" — computed at the chart entry via useEffectiveAnimation. */
  animate: boolean;
}

/** One vertex per axis; `null` where the value is missing (no point there). */
function computeVertices(
  data: ChartData,
  key: string,
  numAxes: number,
  radialScale: ScaleLinear<number, number>,
): Array<{ x: number; y: number } | null> {
  return data.map((row, i) => {
    const value = toChartNumber(row[key]);
    if (value === null) return null;
    const angle = radarAxisAngle(i, numAxes);
    const r = radialScale(value);
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  });
}

const toPoints = (vs: Array<{ x: number; y: number }>) => vs.map((v) => `${v.x},${v.y}`).join(" ");

export function RadarSeries<T extends ChartData>({
  data,
  dataKeys,
  catKey: _catKey,
  radialScale,
  numAxes,
  colorMap,
  fillOpacity,
  showDots,
  dotRadius,
  hoveredIndex,
  animate,
}: RadarSeriesProps<T>) {
  const series = dataKeys.map((key) => ({
    key,
    color: colorMap[key] ?? "#000",
    vertices: computeVertices(data, key, numAxes, radialScale),
  }));

  return (
    <g className={`${CHART_CLASS_PREFIX}-radar-chart-series`}>
      {series.map(({ key, color, vertices }, seriesIdx) => {
        // A missing value leaves a gap at its axis (no line, no fill there),
        // as line charts do. With every value present this is the usual
        // closed polygon.
        const runs = radarPresentRuns(vertices.map((v) => v !== null));
        const runVertices = (runs ?? []).map((run) => run.map((i) => vertices[i]!));
        const points = runs === null ? toPoints(vertices as Array<{ x: number; y: number }>) : "";

        const { className: animationClass, animationDelay } = entranceProps(
          animate,
          `${CHART_CLASS_PREFIX}-radar-chart-polygon--animated`,
          seriesIdx * 80,
        );

        return (
          <g key={key}>
            {runs === null ? (
              <>
                <polygon
                  points={points}
                  fill={color}
                  fillOpacity={fillOpacity}
                  className={`${CHART_CLASS_PREFIX}-radar-chart-polygon-area ${animationClass}`}
                  style={{ animationDelay }}
                />
                <polygon
                  points={points}
                  className={`${CHART_CLASS_PREFIX}-radar-chart-polygon-stroke ${animationClass}`}
                  stroke={color}
                  style={{ animationDelay }}
                />
              </>
            ) : (
              runVertices.map((run, r) =>
                run.length === 1 ? (
                  // A lone axis has no line of its own: a dot keeps it visible.
                  showDots ? null : (
                    <circle
                      key={r}
                      cx={run[0]!.x}
                      cy={run[0]!.y}
                      r={dotRadius}
                      fill={color}
                      className={`${CHART_CLASS_PREFIX}-radar-chart-dot`}
                    />
                  )
                ) : (
                  <g key={r}>
                    {/* The fill under this piece, from the centre out. */}
                    <polygon
                      points={toPoints([{ x: 0, y: 0 }, ...run])}
                      fill={color}
                      fillOpacity={fillOpacity}
                      className={`${CHART_CLASS_PREFIX}-radar-chart-polygon-area ${animationClass}`}
                      style={{ animationDelay }}
                    />
                    <polyline
                      points={toPoints(run)}
                      className={`${CHART_CLASS_PREFIX}-radar-chart-polygon-stroke ${animationClass}`}
                      stroke={color}
                      style={{ animationDelay }}
                    />
                  </g>
                ),
              )
            )}
            {showDots &&
              vertices.map((v, i) => {
                if (!v) return null;
                const isHoveredAxis = hoveredIndex === i;
                const r = isHoveredAxis ? dotRadius * 1.5 : dotRadius;
                const opacity = hoveredIndex !== null && !isHoveredAxis ? 0.3 : 1;

                return (
                  <circle
                    key={i}
                    cx={v.x}
                    cy={v.y}
                    r={r}
                    fill={color}
                    className={`${CHART_CLASS_PREFIX}-radar-chart-dot`}
                    style={{ opacity }}
                  />
                );
              })}
          </g>
        );
      })}
      {/* The hovered axis gets an active dot where each series crosses it (the
          Recharts radar's activeDot). Like the line/area crosshair dots they stay
          mounted, glide from axis to axis and fade in and out. Vertex dots, when
          on, show the hover themselves. */}
      {!showDots && (
        <g className={`${CHART_CLASS_PREFIX}-radar-chart-active-dots`}>
          {series.map(({ key, color, vertices }) => {
            const v = hoveredIndex !== null ? vertices[hoveredIndex] : undefined;
            return (
              <FadeFollower key={key} x={v?.x ?? 0} y={v?.y ?? 0} visible={!!v}>
                <circle r={4} className={`${CHART_CLASS_PREFIX}-radar-chart-active-dot-outer`} />
                <circle
                  r={2}
                  fill={color}
                  className={`${CHART_CLASS_PREFIX}-radar-chart-active-dot-inner`}
                />
              </FadeFollower>
            );
          })}
        </g>
      )}
    </g>
  );
}
