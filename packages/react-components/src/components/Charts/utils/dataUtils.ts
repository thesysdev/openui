import type { ChartData, LegendItem } from "../types";

export interface ChartConfig {
  [key: string]: {
    label: string;
    icon?: React.ComponentType;
    color?: string;
    transformed?: string;
  };
}

const EMPTY: readonly never[] = Object.freeze([]);

/**
 * The chart's data, or an empty list when it's null / undefined / not an
 * array (e.g. `useState(null)` before a fetch, or a half-streamed answer).
 * Charts then show their "No data available" state instead of crashing. The
 * empty list is one shared instance, so memoised work doesn't re-run.
 */
export function chartDataOrEmpty<T>(data: T | null | undefined): T {
  return (Array.isArray(data) ? data : EMPTY) as T;
}

/**
 * The series keys: every key but the category, in first-seen order across ALL
 * rows. A series whose first row leaves its key out (no data yet) still counts.
 */
export const getDataKeys = (data: ChartData, categoryKey: string): string[] => {
  const keys = new Set<string>();
  for (const row of data) {
    for (const key of Object.keys(row)) {
      if (key !== categoryKey) keys.add(key);
    }
  }
  return Array.from(keys);
};

export const get2dChartConfig = (
  dataKeys: string[],
  colors: string[],
  transformedKeys: Record<string, string>,
  icons?: Partial<Record<string | number, React.ComponentType>>,
): ChartConfig => {
  return dataKeys.reduce(
    (config, key, index) => ({
      ...config,
      [key]: {
        label: key,
        icon: icons?.[key],
        color: colors[index],
        transformed: transformedKeys[key],
      },
    }),
    {},
  );
};

export const getLegendItems = (
  dataKeys: string[],
  colors: string[],
  icons?: Partial<Record<string | number, React.ComponentType>>,
): LegendItem[] => {
  return dataKeys.map((key, index) => ({
    key,
    label: key,
    color: colors[index] ?? "#000000",
    icon: icons?.[key] as React.ComponentType | undefined,
  }));
};
