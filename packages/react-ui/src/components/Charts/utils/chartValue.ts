/**
 * Reads one data cell as a plottable number, or `null` when the value is
 * missing: `null`, `undefined`, an empty string, `NaN`/`Infinity`, or a string
 * that isn't a number. Numeric strings ("12") still count, booleans count as
 * 1/0, and a literal `0` stays 0.
 *
 * Line and area charts skip a point where this returns `null` (the line joins
 * the points on either side) instead of drawing it at zero, and the tooltip
 * says "No data".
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

/**
 * The values to stack, one row per data row and one column per series in
 * `dataKeys` order (`null` = missing).
 *
 * With `joinGaps`, a missing value that has real values on both sides of it
 * becomes the straight-line value between them. That's where the joined line
 * is drawn, so the series above stack on the line the reader sees and keep
 * their own real values. A missing value at the start or end of a series has
 * nothing to join to and stays `null`.
 */
export function stackInputRows(
  data: ReadonlyArray<Record<string, unknown>>,
  dataKeys: readonly string[],
  joinGaps: boolean,
): Array<Array<number | null>> {
  const rows = data.map((row) => dataKeys.map((key) => toChartNumber(row[key])));
  if (!joinGaps) return rows;
  for (let s = 0; s < dataKeys.length; s++) {
    let prev = -1;
    for (let i = 0; i < rows.length; i++) {
      const value = rows[i]![s];
      if (value === null || value === undefined) continue;
      if (prev >= 0 && i - prev > 1) {
        const from = rows[prev]![s]!;
        for (let j = prev + 1; j < i; j++) {
          rows[j]![s] = from + ((value - from) * (j - prev)) / (i - prev);
        }
      }
      prev = i;
    }
  }
  return rows;
}

/**
 * For stacked series (one running total, in `dataKeys` order): whether the
 * series at `seriesIndex` has no known top in this row of `stackInputRows`.
 * That's the case when its own value or any value below it is still missing
 * (nothing to join to), since the running total there is unknown.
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
 * - `"join"`: area stacks. A missing value between two real ones takes the
 *   joined line's value (see `stackInputRows`). A series whose total is still
 *   unknown at a row (its value or one below it has nothing to join to) adds
 *   nothing there and isn't drawn there.
 * - `"skip"`: step area stacks. Like `"join"`, but nothing is joined: a step
 *   has no single height across a gap, so joining would invent a flat run.
 */
export type StackMissing = "zero" | "join" | "skip";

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
  if (missing === "zero") {
    const rows = stackInputRows(data, dataKeys, false);
    return {
      values: rows.map((row) => row.map((v) => v ?? 0)),
      drawn: rows.map((row) => row.map((v) => v !== null)),
    };
  }
  const rows = stackInputRows(data, dataKeys, missing === "join");
  const drawn = rows.map((row) => row.map((_, k) => !isStackedValueMissing(row, k)));
  return {
    values: rows.map((row, i) => row.map((v, k) => (drawn[i]![k] ? v! : 0))),
    drawn,
  };
}
