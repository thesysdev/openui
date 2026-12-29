import { toChartNumber } from "../../utils/chartValue";
import type { ScatterChartData, ScatterInputDataset, ScatterPoint } from "../types";

export interface PlottableScatterData {
  /** Every dataset, holding only the points that have both coordinates. */
  data: ScatterChartData;
  /** `pointIndexes[d][i]` = where plotted point `i` of dataset `d` sits in the input. */
  pointIndexes: number[][];
}

/** Points with both x and y as numbers; the rest are left out. */
export function toPlottableScatterData(
  data: ScatterInputDataset[],
  xKey: string,
  yKey: string,
): PlottableScatterData {
  const pointIndexes: number[][] = [];
  const plotted = data.map((dataset) => {
    const indexes: number[] = [];
    const points: ScatterPoint[] = [];
    dataset.data.forEach((point, index) => {
      const x = toChartNumber(point[xKey]);
      const y = toChartNumber(point[yKey]);
      if (x === null || y === null) return;
      indexes.push(index);
      points.push(point.x === x && point.y === y ? (point as ScatterPoint) : { ...point, x, y });
    });
    pointIndexes.push(indexes);
    return { ...dataset, data: points };
  });
  return { data: plotted, pointIndexes };
}

/**
 * Extracts dataset names from scatter chart data
 * @param data - The scatter chart data (array of datasets)
 * @returns Array of dataset names
 */
export const getScatterDatasets = (data: ScatterChartData): string[] => {
  if (!data || !Array.isArray(data)) {
    return [];
  }
  return data.map((dataset) => dataset.name);
};

/**
 * Flattens scatter datasets into one list of points
 * @param data - The scatter chart data (array of datasets)
 * @param datasets - Array of dataset names to include
 * @param colors - Array of colors for datasets
 * @returns Flattened array of all points with color and dataset info
 */
export const transformScatterData = (
  data: ScatterChartData,
  datasets: string[],
  colors: string[],
) => {
  // Guard against undefined or null data
  if (!data || !Array.isArray(data) || data.length === 0) {
    return [];
  }

  const datasetColors: { [key: string]: string } = {};
  datasets.forEach((ds, i) => {
    datasetColors[ds] = colors[i] ?? "transparent";
  });

  // Flatten all datasets into a single array with dataset info
  const transformedPoints: Array<ScatterPoint & { color: string; dataset: string }> = [];

  data.forEach((dataset) => {
    // Use only palette colors, ignore any hardcoded colors in datasets
    const color = datasetColors[dataset.name] || "transparent";

    dataset.data.forEach((point) => {
      transformedPoints.push({
        ...point,
        x: Number(point.x),
        y: Number(point.y),
        z: point["z"] ? Number(point["z"]) : undefined,
        color,
        dataset: dataset.name,
      });
    });
  });

  return transformedPoints;
};

/**
 * Calculates the domain for scatter chart axes
 * @param data - The scatter chart data (array of datasets)
 * @param axis - Which axis ('x' or 'y')
 * @returns Domain array [min, max] with padding
 */
export const calculateScatterDomain = (
  data: ScatterChartData,
  axis: "x" | "y",
): [number, number] => {
  if (!data || !Array.isArray(data) || !data.length) return [0, 100];

  // Flatten all data points from all datasets
  const allPoints = data.flatMap((dataset) => dataset.data);

  const values = allPoints.map((point) => Number(point[axis])).filter((val) => Number.isFinite(val));
  if (!values.length) return [0, 100];

  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = (max - min) * 0.1 || Math.abs(min) * 0.1 || 1; // 10% padding, non-zero for flat domains
  const lower = min >= 0 ? Math.max(0, min - padding) : min - padding;

  return [lower, max + padding];
};

/**
 * Formats scatter chart data for tooltip display
 * @param dataKey - The data key being displayed
 * @param value - The value to format
 * @param unit - Optional unit to append
 * @returns Formatted string
 */
export const formatScatterTooltipValue = (value: number | string, unit?: string): string => {
  const formattedValue = typeof value === "number" ? value.toLocaleString() : value;
  return unit ? `${formattedValue} ${unit}` : formattedValue;
};
