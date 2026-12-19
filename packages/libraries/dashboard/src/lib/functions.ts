import { defineFunction } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { isoDay, parseDay, readRange, shiftDay } from "../components/filters/dateRange";

/**
 * A date filter's value as the days it covers, so a program passes real dates to its tools
 * instead of decoding "30d" or "2026-10-01..2026-10-31" itself.
 */
export const DateRangeFunction = defineFunction({
  name: "DateRange",
  description:
    'The days a date filter\'s value covers, as "YYYY-MM-DD" text: a preset ends today: "<n>d", "<n>w", "<n>m" or "<n>y" for that many days, weeks, months or years, "today", "yesterday", "mtd", "qtd", "ytd", or "all" (from 1900-01-01); a custom range "2026-10-01..2026-10-31" as picked. Gives {start, end, days, previousStart, previousEnd}, end included; the previous period is the same number of days just before start.',
  params: z.object({ value: z.string() }),
  returns: z.object({
    start: z.string(),
    end: z.string(),
    days: z.number(),
    previousStart: z.string(),
    previousEnd: z.string(),
  }),
  fn: ({ value }) => {
    const range = readRange(value, isoDay(new Date()));
    if (!range) throw new Error(`"${value}" is not a date range`);
    const [start, end] = range;
    const days = Math.round((parseDay(end).getTime() - parseDay(start).getTime()) / 86_400_000) + 1;
    return {
      start,
      end,
      days,
      previousStart: shiftDay(start, -days),
      previousEnd: shiftDay(start, -1),
    };
  },
});

export const dashboardFunctions = [DateRangeFunction];
