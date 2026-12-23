import { CalendarDate, type DateValue } from "@internationalized/date";

/**
 * Dates are "YYYY-MM-DD" text and calendar days, never a moment in time: a time zone would move
 * them to the day before or after.
 */
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The day a text names; undefined for anything else, 2026-02-30 too. */
export function readDate(text: unknown): CalendarDate | undefined {
  const parts = typeof text === "string" ? DATE.exec(text) : null;
  if (!parts) return undefined;
  const [year, month, day] = parts.slice(1).map(Number);
  // CalendarDate moves an impossible day to the nearest real one.
  const date = new CalendarDate(year, month, day);
  return date.year === year && date.month === month && date.day === day ? date : undefined;
}

export const writeDate = ({ year, month, day }: DateValue) =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const MONTHS = [
  ...["January", "February", "March", "April", "May", "June", "July", "August"],
  ...["September", "October", "November", "December"],
];

/**
 * "Mar 9, 2026", or the text itself when it is not a date. `digits` is how many the year has at
 * least: 4 in the field, as React's date-fns writes it, and as many as it needs in a sentence.
 */
export function spokenDate(text: string, digits = 1) {
  const date = readDate(text);
  return date
    ? `${MONTHS[date.month - 1].slice(0, 3)} ${date.day}, ${String(date.year).padStart(digits, "0")}`
    : text;
}

/**
 * Why a date falls outside min..max, or undefined. "YYYY-MM-DD" strings compare in date order.
 */
export function outOfRange(text: string, min?: string | null, max?: string | null) {
  if (!text) return undefined;
  if (min && DATE.test(min) && text < min) return `Choose ${spokenDate(min)} or later`;
  if (max && DATE.test(max) && text > max) return `Choose ${spokenDate(max)} or earlier`;
  return undefined;
}
