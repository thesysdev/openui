"use client";

import clsx from "clsx";
import { useCallback, useMemo } from "react";
import { names as baseNames, chartBaseStyles } from "../shared/chartBase.styles";
import { areaChartStyles, names } from "./areaChart.styles";

import {
  useCartesianChartOrchestrator,
  useEffectiveAnimation,
  useExportChartData,
  useStackedData,
  useXScale,
  useYScale,
} from "../hooks";
import { CartesianXAxis } from "../shared/cartesian/axes/CartesianXAxis";
import { CartesianChartLayout } from "../shared/cartesian/layouts/CartesianChartLayout";
import { LineDotCrosshair } from "../shared/cartesian/LineDotCrosshair";
import { findNearestDataIndex } from "../utils/mouseUtils";
import { AreaSeries } from "./parts/AreaSeries";
import { GradientDefs } from "./parts/GradientDefs";

import type { ChartRow } from "../types";
import { stackValues, toChartNumber, type StackMissing } from "../utils/chartValue";
import { CHART_CLASS_PREFIX } from "../utils/constants";
import type { AreaChartData, AreaChartProps } from "./types";

/**
 * Empty-data guard lives here, in a hook-free dispatcher: the chart impl below
 * calls hooks unconditionally, so the "no data" branch must short-circuit
 * *before* any hook runs (a count → 0 transition on a mounted chart would
 * otherwise break the Rules of Hooks).
 */
export function AreaChart<T extends AreaChartData>(props: AreaChartProps<T>) {
  const styles = areaChartStyles;
  const baseStyles = chartBaseStyles;
  if (!props.data || props.data.length === 0) {
    return (
      <div
        className={clsx(
          styles.root,
          names.root,
          names.variant[props.variant ?? "natural"],
          (props.stacked ?? true) && names.stacked.true,
          baseStyles.empty,
          baseNames.empty,
          props.className,
        )}
      >
        <span className={clsx(baseStyles.emptyText, baseNames.emptyText)}>No data available</span>
      </div>
    );
  }
  return <AreaChartImpl {...props} />;
}

// Stacked areas keep one running total per row — a negative value lowers the
// stack — matching Recharts' area charts (bars stack by sign instead).
const AREA_STACK_OFFSET = "none";

function AreaChartImpl<T extends AreaChartData>({
  data,
  categoryKey,
  customPalette,
  variant = "natural",
  tickVariant: tickVariantProp,
  stacked = true,
  grid = true,
  legend: showLegend = true,
  icons,
  isAnimationActive = false,
  showYAxis = true,
  xAxisLabel,
  yAxisLabel,
  className,
  height,
  width: fixedWidth,
  fitLegendInHeight,
  condensed = false,
  density,
  onClick,
  crosshair = false,
  highlight = false,
  activeDots = true,
  yTickCount,
}: AreaChartProps<T>) {
  const styles = areaChartStyles;
  const animate = useEffectiveAnimation(isAnimationActive);
  const mode = condensed ? "fit" : "scroll";
  // Stacked missing values: join across them, except on step areas, where a
  // gap has no single height to stack on (see StackMissing).
  const stackMissing: StackMissing = variant === "step" ? "skip" : "join";

  const orch = useCartesianChartOrchestrator({
    layout: mode,
    data,
    categoryKey,
    themePaletteName: "areaChartPalette",
    customPalette,
    showLegend,
    showYAxis,
    height,
    fixedWidth,
    fitLegendInHeight,
    tickVariantProp: tickVariantProp ?? (condensed ? "singleLine" : "multiLine"),
    chartIdPrefix: "d3ac",
    icons,
    onClick,
    density,
    stacked,
    stackOffset: AREA_STACK_OFFSET,
    stackMissing,
    yTickCount,
  });

  const xScale = useXScale(
    data,
    orch.data.catKey,
    orch.dimensions.chartAreaWidth,
    orch.dimensions.widthOfGroup,
  );
  const stackedData = useStackedData(
    data,
    orch.data.dataKeys,
    stacked,
    AREA_STACK_OFFSET,
    stackMissing,
  );
  // Which stacked series are drawn at which rows (the same rule the stack
  // was built with); null when not stacked.
  const stackDrawn = useMemo(
    () => (stacked ? stackValues(data, orch.data.dataKeys, stackMissing).drawn : null),
    [data, orch.data.dataKeys, stacked, stackMissing],
  );

  // Unstacked series whose values are entirely <= 0 hang below the zero line —
  // flip their fill gradient so the strongest opacity stays at the data edge.
  // Stacked series sit on the running total, so their gradient never flips.
  const negativeKeys = useMemo(() => {
    const keys = new Set<string>();
    if (stacked) return keys;
    for (const key of orch.data.dataKeys) {
      let max = -Infinity;
      for (const row of data) max = Math.max(max, Number(row[key]) || 0);
      if (max <= 0) keys.add(key);
    }
    return keys;
  }, [data, orch.data.dataKeys, stacked]);
  const yScale = useYScale(
    data,
    orch.data.dataKeys,
    orch.dimensions.chartInnerHeight,
    stacked,
    AREA_STACK_OFFSET,
    stackMissing,
  );

  const getYValue = useCallback(
    (row: ChartRow, key: string, seriesIndex: number) => {
      // A missing value has no point on the line, so no hover dot.
      const value = toChartNumber(row[key]);
      if (value === null) return null;
      if (stackedData && orch.hover.hoveredIndex !== null) {
        // Nor does a stacked series that isn't drawn at this row.
        if (stackDrawn?.[orch.hover.hoveredIndex]?.[seriesIndex] === false) return null;
        const series = stackedData[seriesIndex];
        const point = series?.[orch.hover.hoveredIndex];
        // The running total after this series — the edge its line is drawn on.
        return point ? point[1] : 0;
      }
      return value;
    },
    [stackedData, stackDrawn, orch.hover.hoveredIndex],
  );

  const findIndex = useCallback((mouseX: number) => findNearestDataIndex(xScale, mouseX), [xScale]);
  const mouseHandlers = orch.hover.createMouseHandlers(findIndex);

  // PPTX print-export JSON — mirrors react-ui's AreaChart call (type:'area',
  // no extraOptions). Undefined off the print path.
  const exportData = useExportChartData({
    type: "area",
    data,
    categoryKey: orch.data.catKey,
    dataKeys: orch.data.dataKeys,
    colors: orch.data.colors,
    legend: showLegend,
    xAxisLabel,
    yAxisLabel,
  });

  return (
    <CartesianChartLayout
      classes={{
        ...names,
        svg: clsx(styles.svg, names.svg),
        group: clsx(styles.group, names.group),
        containerInner: clsx(styles.containerInner, names.containerInner),
        yAxisContainer: clsx(styles.yAxisContainer, names.yAxisContainer),
        mainContainer: clsx(styles.mainContainer, names.mainContainer),
        yTick: clsx(styles.yTick, names.yTick),
        gridLine: clsx(styles.gridLine, names.gridLine),
      }}
      orch={orch}
      yScale={yScale}
      mouseHandlers={mouseHandlers}
      classPrefix="area-chart"
      chartType="area"
      exportData={exportData}
      ariaLabel="Area chart"
      showYAxis={showYAxis}
      grid={grid}
      showLegend={showLegend}
      xAxisLabel={xAxisLabel}
      yAxisLabel={yAxisLabel}
      yTickCount={yTickCount}
      className={clsx(
        styles.root,
        names.root,
        names.variant[variant],
        stacked && names.stacked.true,
        className,
      )}
      defs={
        <GradientDefs
          negativeKeys={negativeKeys}
          dataKeys={orch.data.dataKeys}
          transformedKeys={orch.data.transformedKeys}
          colors={orch.data.colorMap}
          chartId={orch.identity.chartId}
          chartWidth={orch.dimensions.chartAreaWidth}
          chartHeight={orch.dimensions.chartInnerHeight}
        />
      }
      series={
        <>
          <AreaSeries
            data={data}
            dataKeys={orch.data.dataKeys}
            xScale={xScale}
            yScale={yScale}
            variant={variant}
            stackedData={stackedData}
            stackDrawn={stackDrawn}
            categoryKey={orch.data.catKey}
            transformedKeys={orch.data.transformedKeys}
            colors={orch.data.colorMap}
            chartId={orch.identity.chartId}
            isAnimationActive={animate}
          />
          <LineDotCrosshair
            hoveredIndex={orch.hover.hoveredIndex}
            xScale={xScale}
            yScale={yScale}
            data={data}
            dataKeys={orch.data.dataKeys}
            categoryKey={orch.data.catKey}
            colors={orch.data.colorMap}
            chartHeight={orch.dimensions.chartInnerHeight}
            getYValue={getYValue}
            classes={{
              ...names,
              group: clsx(styles.group, names.group),
              crosshairLine: clsx(styles.crosshairLine, names.crosshairLine),
              activeDotOuter: clsx(styles.activeDotOuter, names.activeDotOuter),
              activeDotInner: clsx(styles.activeDotInner, names.activeDotInner),
            }}
            classPrefix={`${CHART_CLASS_PREFIX}-area-chart`}
            crosshair={crosshair}
            highlight={highlight}
            activeDots={activeDots}
          />
        </>
      }
      xAxis={
        <CartesianXAxis
          mode={mode}
          scale={xScale}
          classPrefix={`${CHART_CLASS_PREFIX}-area-chart`}
          classes={names}
          tickClassName={clsx(styles.xTick, names.xTick)}
          angledTickClassName={clsx(styles.xTickAngled, names.xTickAngled)}
          tickVariant={orch.dimensions.tickVariant}
          widthOfGroup={orch.dimensions.widthOfGroup}
          labelHeight={orch.xAxis.xAxisHeight}
          labelWidth={orch.xAxis.labelWidth}
          maxLines={orch.xAxis.maxLines}
          labelInterval={orch.dimensions.labelInterval}
          angle={orch.xAxis.angle}
          chartWidth={orch.dimensions.chartAreaWidth}
          yAxisWidth={orch.dimensions.effectiveYAxisWidth}
        />
      }
    />
  );
}
