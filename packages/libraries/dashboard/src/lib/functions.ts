import { defineFunction } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { isoDay, parseDay, presetRange, RANGE, shiftDay } from "../components/filters/dateRange";

/**
 * A date filter's value as the days it covers, so a program passes real dates to its tools
 * instead of decoding "30d" or "2026-10-01..2026-10-31" itself.
 */
export const DateRangeFunction = defineFunction({
  name: "DateRange",
  description:
    'The days a date filter\'s value covers, as "YYYY-MM-DD" text: a preset ("7d", "30d", "90d", "12m", "ytd") ends today, a custom range "2026-10-01..2026-10-31" as picked. Gives {start, end, days, previousStart, previousEnd}, end included; the previous period is the same number of days just before start.',
  params: z.object({ value: z.string() }),
  returns: z.object({
    start: z.string(),
    end: z.string(),
    days: z.number(),
    previousStart: z.string(),
    previousEnd: z.string(),
  }),
  fn: ({ value }) => {
    const text = value.trim().toLowerCase();
    const custom = RANGE.exec(text);
    const range = custom ? [custom[1]!, custom[2]!].sort() : presetRange(text, isoDay(new Date()));
    if (!range) throw new Error(`"${value}" is not a date range`);
    const [start, end] = range as [string, string];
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
