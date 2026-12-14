"use client";

import clsx from "clsx";
import type { CSSProperties } from "react";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Separator } from "../../Separator";
import { useTheme } from "../../ThemeProvider";
import { useChartShell } from "../hooks/core/useChartShell";
import { ChartShell } from "../shared/core/ChartShell";
import { DefaultLegend } from "../shared/core/DefaultLegend/DefaultLegend";
import type { StackedLegendItem } from "../shared/core/legend";
import { ChartTooltip } from "../shared/core/PortalTooltip/ChartTooltip";
import { StackedLegend } from "../shared/core/StackedLegend";
import type { LegendItem } from "../types";
import { MISSING_VALUE_LABEL, toChartNumber } from "../utils/chartValue";
import { resolvePalette } from "../utils/paletteUtils";
import { numberTickFormatter } from "../utils/styleUtils";
import { segmentShare, segmentValue } from "./parts/segmentedBarGeometry";
import { names, segmentedBarStyles } from "./segmentedBar.styles";
import type { SegmentedBarData, SegmentedBarProps } from "./types";

/**
 * A thin div-based stacked progress bar — a faithful visual port of react-ui's
 * `SingleStackedBar`. One horizontal track split into segments sized by SHARE
 * OF TOTAL (value / Σ), the compact `DefaultLegend` by default. Hovering a segment (or a
 * legend row) highlights it, dims the rest, and shows a value/percentage
 * tooltip. Adapted to viz conventions: no named-palette `theme` prop (colors
 * come from the react-ui `ThemeProvider` via `resolvePalette`), no in-track
 * labels, no legend visibility toggle (openui only hover-highlights).
 */
export function SegmentedBar<T extends SegmentedBarData>({
  data,
  categoryKey,
  dataKey,
  customPalette,
  legend = true,
  legendVariant = "default",
  isAnimationActive = false,
  className,
  style,
}: SegmentedBarProps<T>) {
  const styles = segmentedBarStyles;
  const containerRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [isLegendExpanded, setIsLegendExpanded] = useState(false);

  const { isPrinting, isEmpty, containerWidth } = useChartShell({
    data,
    showLegend: legend,
    containerRef,
    legendRef,
  });

  // Entrance/width tween gate: printing always snaps to the settled frame.
  const animate = isAnimationActive && !isPrinting;

  const { theme } = useTheme();

  // Ordered ramp, one hue per segment by INPUT order — matches openui's
  // `themePaletteName: 'barChartPalette'`.
  const ramp = useMemo(
    () => resolvePalette(theme, "barChartPalette", customPalette),
    [theme, customPalette],
  );

  // Segments sized by share of the total (value / Σ), computed inline like
  // openui. Keys disambiguate duplicate categories (LLMs re-emit them).
  const segments = useMemo(() => {
    if (!data || data.length === 0) return [];
    const catKey = String(categoryKey);
    const valKey = String(dataKey);
    const values = data.map((row) => segmentValue(row[valKey]));
    const total = values.reduce((sum, v) => sum + v, 0);
    return data.map((row, index) => {
      const share = segmentShare(values[index] ?? 0, total);
      return {
        key: `${String(row[catKey])}-${index}`,
        label: String(row[catKey]),
        value: values[index] ?? 0,
        share,
        percentage: share * 100,
        color: ramp[index % ramp.length] ?? "#000000",
        // No data: no segment, and the legend says "No data" (not 0%).
        missing: toChartNumber(row[valKey]) === null,
      };
    });
  }, [data, categoryKey, dataKey, ramp]);

  const stackedLegendItems = useMemo<StackedLegendItem[]>(
    () =>
      segments.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color,
        value: s.value,
        ...(s.missing ? { missing: true } : {}),
      })),
    [segments],
  );

  const legendItems = useMemo<LegendItem[]>(
    () =>
      segments.map((s) => ({
        key: s.key,
        label: s.label,
        color: s.color,
        percentage: s.percentage,
        ...(s.missing ? { missing: true } : {}),
      })),
    [segments],
  );

  // Position the tooltip at the top-center of a segment, in VIEWPORT coords
  // (viz's ChartTooltip positions a virtual element by raw client rect).
  const positionTooltipOver = useCallback((index: number) => {
    // By index, not DOM position: a segment with no data isn't rendered.
    const segmentEl = containerRef.current?.querySelector(
      `.${names.segment}[data-index="${index}"]`,
    ) as HTMLElement | null;
    if (!segmentEl) return;
    const rect = segmentEl.getBoundingClientRect();
    setTooltipPosition({ x: rect.left + rect.width / 2, y: rect.top });
  }, []);

  const handleSegmentEnter = useCallback(
    (index: number, e: React.MouseEvent<HTMLDivElement>) => {
      const segment = segments[index];
      if (!segment) return;
      setActiveIndex(index);
      setHoveredKey(segment.key);
      const rect = e.currentTarget.getBoundingClientRect();
      setTooltipPosition({ x: rect.left + rect.width / 2, y: rect.top });
    },
    [segments],
  );

  const clearHover = useCallback(() => {
    setActiveIndex(null);
    setHoveredKey(null);
    setTooltipPosition(null);
  }, []);

  // Legend-row hover ↔ segment: highlight the matching segment (dim the rest)
  // and float the tooltip over it — the key↔index map.
  const handleLegendHover = useCallback(
    (key: string | null) => {
      if (key === null) {
        clearHover();
        return;
      }
      const index = segments.findIndex((s) => s.key === key);
      if (index < 0) return;
      setActiveIndex(index);
      setHoveredKey(key);
      positionTooltipOver(index);
    },
    [segments, clearHover, positionTooltipOver],
  );

  const activeSegment = activeIndex !== null ? segments[activeIndex] : undefined;

  return (
    <ChartShell
      containerRef={containerRef}
      className={clsx(
        styles.root,
        names.root,
        isAnimationActive && names.isAnimationActive.true,
        animate && styles.isAnimationActive,
        styles.legendVariant[legendVariant],
        names.legendVariant[legendVariant],
        legend && styles.legend,
        legend && names.legend.true,
        className,
      )}
      style={style ?? {}}
      isEmpty={isEmpty}
    >
      {() => (
        <>
          <div className={clsx(styles.track, names.track)} role="img" aria-label="Segmented bar">
            {segments.map((segment, index) => {
              // No data: no segment at all (not a zero-width sliver).
              if (segment.missing) return null;
              const isActive = activeIndex === null || activeIndex === index;
              return (
                <div
                  key={segment.key}
                  data-index={index}
                  className={clsx(styles.segment, names.segment)}
                  style={
                    {
                      "--_openui-segmented-bar-segment-width": `${segment.percentage}%`,
                      "--_openui-segmented-bar-segment-background-color": segment.color,
                      "--_openui-segmented-bar-segment-opacity": isActive ? 1 : 0.5,
                    } as CSSProperties
                  }
                  onMouseEnter={(e) => handleSegmentEnter(index, e)}
                  onMouseLeave={clearHover}
                >
                  <div className={clsx(styles.segmentLine, names.segmentLine)} />
                </div>
              );
            })}
          </div>

          {activeSegment && tooltipPosition && (
            <ChartTooltip
              label={activeSegment.label}
              items={[
                {
                  name: "Value",
                  value: activeSegment.missing
                    ? MISSING_VALUE_LABEL
                    : numberTickFormatter(activeSegment.value),
                  color: activeSegment.color,
                },
                {
                  name: "Percentage",
                  value: activeSegment.missing ? "—" : `${activeSegment.percentage.toFixed(1)}%`,
                  color: activeSegment.color,
                },
              ]}
              viewportPosition={tooltipPosition}
              placement="top"
            />
          )}

          {legend && legendVariant === "default" && (
            <>
              <Separator />
              <DefaultLegend
                className={clsx(styles.defaultLegend, names.defaultLegend)}
                ref={legendRef}
                items={legendItems}
                isExpanded={isLegendExpanded}
                setIsExpanded={setIsLegendExpanded}
                containerWidth={containerWidth}
                style={{ "--_openui-segmented-bar-default-legend-padding-top": 0 } as CSSProperties}
              />
            </>
          )}

          {legend && legendVariant === "stacked" && (
            // Wrapper carries `legendRef` so `useChartShell`'s (required) legend
            // measurement is attached in this mode too — the `default` variant
            // attaches it via `DefaultLegend`. `StackedLegend` keeps its own
            // class (and its `margin-top`), so the layout is unchanged.
            <div ref={legendRef} className={names.legendWrapper}>
              <StackedLegend
                items={stackedLegendItems}
                activeKey={hoveredKey}
                onItemHover={handleLegendHover}
                layout="showMore"
                separator
                showTitle={false}
                containerWidth={containerWidth}
                className={clsx(styles.stackedLegend, names.stackedLegend)}
              />
            </div>
          )}
        </>
      )}
    </ChartShell>
  );
}
