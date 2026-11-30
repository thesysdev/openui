/**
 * Reads one data cell as a plottable number, or `null` when the value is
 * missing: `null`, `undefined`, an empty string, `NaN`/`Infinity`, or a string
 * that isn't a number. Numeric strings ("12") still count, booleans count as
 * 1/0, and a literal `0` stays 0.
 *
 * Line and area charts leave a gap where this returns `null` (no line, no
 * area) instead of drawing the point at zero, and the tooltip says "No data".
 */
export function toChartNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // true/false plot as 1/0, as they did before missing values existed.
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    if (value.trim() === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Tooltip text for a missing value. */
export const MISSING_VALUE_LABEL = "No data";

/** The values to stack: one row per data row, one column per series in
 *  `dataKeys` order (`null` = missing). */
export function stackInputRows(
  data: ReadonlyArray<Record<string, unknown>>,
  dataKeys: readonly string[],
): Array<Array<number | null>> {
  return data.map((row) => dataKeys.map((key) => toChartNumber(row[key])));
}

export interface StackValues {
  /** The value each series adds to the stack, per row: a missing value adds
   *  nothing (0), so the series above still sit on what is there. */
  values: number[][];
  /** Whether each series has a value (and is drawn) at each row. A missing
   *  value leaves a gap in that series only. */
  drawn: boolean[][];
}

/** The stack input for `data`: one row per data row, one column per series. */
export function stackValues(
  data: ReadonlyArray<Record<string, unknown>>,
  dataKeys: readonly string[],
): StackValues {
  const rows = stackInputRows(data, dataKeys);
  return {
    values: rows.map((row) => row.map((v) => v ?? 0)),
    drawn: rows.map((row) => row.map((v) => v !== null)),
  };
}
