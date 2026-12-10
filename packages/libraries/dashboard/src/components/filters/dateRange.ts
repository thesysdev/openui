export const RANGE = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;

/* Days are local "YYYY-MM-DD" strings: they sort and compare as text. */
export const pad2 = (n: number) => String(n).padStart(2, "0");
export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
export const parseDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
export const shiftDay = (day: string, days: number) => {
  const date = parseDay(day);
  date.setDate(date.getDate() + days);
  return isoDay(date);
};
export const dayLabel = (day: string, withYear: boolean) =>
  parseDay(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
  });

export function formatRange(value: string): string | null {
  const match = RANGE.exec(value);
  if (!match) return null;
  const sameYear = match[1]!.slice(0, 4) === match[2]!.slice(0, 4);
  return `${dayLabel(match[1]!, !sameYear)} – ${dayLabel(match[2]!, true)}`;
}

/** The days a relative preset covers, ending today: 7d, 4w, 12m, 1y, today, yesterday, mtd, qtd, ytd, all. */
export function presetRange(value: string, today: string): [string, string] | null {
  const span = /^([1-9]\d*)([dwmy])$/.exec(value);
  if (span) {
    const count = Number(span[1]);
    if (span[2] === "d" || span[2] === "w") {
      return [shiftDay(today, 1 - count * (span[2] === "w" ? 7 : 1)), today];
    }
    const start = parseDay(today);
    start.setMonth(start.getMonth() - count * (span[2] === "y" ? 12 : 1));
    return [shiftDay(isoDay(start), 1), today];
  }
  const quarter = pad2(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1);
  const yesterday = shiftDay(today, -1);
  const starts: Record<string, [string, string]> = {
    today: [today, today],
    yesterday: [yesterday, yesterday],
    mtd: [`${today.slice(0, 8)}01`, today],
    qtd: [`${today.slice(0, 5)}${quarter}-01`, today],
    ytd: [`${today.slice(0, 4)}-01-01`, today],
    all: ["1900-01-01", today],
  };
  return starts[value] ?? null;
}

/** A date filter's value (a preset or a custom "from..to" range) as its first and last day. */
export function readRange(value: string, today: string): [string, string] | null {
  const text = value.trim().toLowerCase();
  const custom = RANGE.exec(text);
  if (custom) return [custom[1]!, custom[2]!].sort() as [string, string];
  return presetRange(text, today);
}
