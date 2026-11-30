"use client";

import { defineComponent } from "@openuidev/react-lang";
import React from "react";
import { z } from "zod/v4";
import { ScatterChart as ScatterChartComponent } from "../../components/Charts";
import { toScatterNumber } from "../../components/Charts/ScatterChart/utils/scatterChartUtils";
import { asArray, hasAllProps } from "../helpers";
import { ScatterSeriesSchema } from "./ScatterSeries";

export const ScatterChartSchema = z.object({
  datasets: z.array(ScatterSeriesSchema),
  xLabel: z.string().optional(),
  yLabel: z.string().optional(),
});

const unwrap = (node: any) => (node?.type === "element" ? node.props : node);

export const ScatterChart = defineComponent({
  name: "ScatterChart",
  props: ScatterChartSchema,
  description: "X/Y scatter plot; use for correlations, distributions, and clustering",
  component: ({ props }) => {
    if (!hasAllProps(props as Record<string, unknown>, "datasets")) return null;
    const rawDatasets = asArray((props as any).datasets);
    const data = rawDatasets.map((ds: any) => {
      const dsProps = unwrap(ds);
      const rawPoints = asArray(dsProps?.points);
      return {
        name: (dsProps?.name ?? "") as string,
        // A point missing x or y (e.g. `Point(2, ` mid-stream) is skipped until
        // both arrive; a missing or non-numeric `z` just drops the size.
        data: rawPoints.flatMap((pt: any) => {
          const ptProps = unwrap(pt);
          const x = toScatterNumber(ptProps?.x);
          const y = toScatterNumber(ptProps?.y);
          if (x === null || y === null) return [];
          const z = toScatterNumber(ptProps?.z);
          return [{ x, y, ...(z !== null ? { z } : {}) }];
        }),
      };
    });
    if (!data.length) return null;
    return React.createElement(ScatterChartComponent, {
      data,
      xAxisDataKey: "x",
      yAxisDataKey: "y",
      xAxisLabel: props.xLabel,
      yAxisLabel: props.yLabel,
      isAnimationActive: false,
    });
  },
});
