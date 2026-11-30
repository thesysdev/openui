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

/** The data, or an empty list if it isn't an array (e.g. null). */
export function chartDataOrEmpty<T>(data: T | null | undefined): T {
  return (Array.isArray(data) ? data : EMPTY) as T;
}

/** Series keys from every row, in first-seen order. */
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
