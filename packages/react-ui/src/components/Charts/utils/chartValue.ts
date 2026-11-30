/**
 * Reads one data cell as a plottable number, or `null` when the value is
 * missing: `null`, `undefined`, an empty string, `NaN`/`Infinity`, or a string
 * that isn't a number. Numeric strings ("12") still count, and a literal `0`
 * stays 0.
 *
 * Line and area charts leave a gap where this returns `null` instead of
 * drawing the point at zero, and the tooltip says "No data".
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
