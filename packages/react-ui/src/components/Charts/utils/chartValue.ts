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

/**
 * For stacked series (one running total, in `dataKeys` order): whether the
 * series at `seriesIndex` has no known top in this row of `stackInputRows`.
 * That's the case when its own value or any value below it is missing, since
 * the running total there is unknown.
 */
export function isStackedValueMissing(
  values: ReadonlyArray<number | null>,
  seriesIndex: number,
): boolean {
  for (let k = 0; k <= seriesIndex && k < values.length; k++) {
    if (values[k] === null || values[k] === undefined) return true;
  }
  return false;
}

/**
 * How stacked series treat a missing value:
 * - `"zero"`: it stacks as 0 (bars).
 * - `"gap"`: area stacks. A series whose total is unknown at a row (its own
 *   value or one below it is missing) adds nothing there and isn't drawn
 *   there, so the chart shows a gap instead of a made-up total.
 */
export type StackMissing = "zero" | "gap";

export interface StackValues {
  /** The value each series adds to the stack, per row (never NaN). */
  values: number[][];
  /** Whether each series' top is known (and drawn) at each row. */
  drawn: boolean[][];
}

/** The stack input for `data`, one row per data row, one column per series. */
export function stackValues(
  data: ReadonlyArray<Record<string, unknown>>,
  dataKeys: readonly string[],
  missing: StackMissing,
): StackValues {
  const rows = stackInputRows(data, dataKeys);
  if (missing === "zero") {
    return {
      values: rows.map((row) => row.map((v) => v ?? 0)),
      drawn: rows.map((row) => row.map((v) => v !== null)),
    };
  }
  const drawn = rows.map((row) => row.map((_, k) => !isStackedValueMissing(row, k)));
  return {
    values: rows.map((row, i) => row.map((v, k) => (drawn[i]![k] ? v! : 0))),
    drawn,
  };
}
