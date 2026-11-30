/**
 * Reads one data cell as a plottable number, or `null` when the value is
 * missing: `null`, `undefined`, an empty string, `NaN`/`Infinity`, or a string
 * that isn't a number. Numeric strings ("12") still count, and a literal `0`
 * stays 0.
 *
 * Line and area charts skip a point where this returns `null` (the line joins
 * the points on either side) instead of drawing it at zero, and the tooltip
 * says "No data".
 */
export function toChartNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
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
 * For stacked series (one running total, in `dataKeys` order): whether the
 * series at `seriesIndex` has no known top at this row. That's the case when
 * its own value or any value stacked below it is missing, since the running
 * total there is unknown. The series skips that point; drawing it would make
 * the total look like it dropped.
 */
export function isStackedValueMissing(
  row: Record<string, unknown>,
  dataKeys: readonly string[],
  seriesIndex: number,
): boolean {
  for (let k = 0; k <= seriesIndex && k < dataKeys.length; k++) {
    if (toChartNumber(row[dataKeys[k]!]) === null) return true;
  }
  return false;
}
