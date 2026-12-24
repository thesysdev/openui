/** What a Chart reads in a program's rows: which column names them, which hold numbers, and those. */
import {
  defaultLightTheme,
  type IntelligentTheme,
} from "../../components/ThemeProvider/defaultThemes";

export type Row = Record<string, string | number | null>;

export const rowsOf = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]).filter((r) => r && typeof r === "object") : [];

const BLANK = /^\s*(n\/a|—|–|-)?\s*$/i;
const NUMBER =
  /^[-+−]?[$€£¥₹]?\s?(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:\.\d+)?\s?([kmb%])?$/i;
const DECIMAL = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/** A number, or a string like "12", "1,200", "$9.50", "45%", ".5" or "1e2" read as one; null otherwise. */
export const toNumber = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (DECIMAL.test(text)) return toNumber(Number(text));
  const match = NUMBER.exec(text);
  if (!match) return null;
  const unit = match[1]?.toLowerCase();
  const factor = unit === "k" ? 1e3 : unit === "m" ? 1e6 : unit === "b" ? 1e9 : 1;
  return toNumber(Number(text.replace("−", "-").replace(/[$€£¥₹,%kmb\s]/gi, "")) * factor);
};

const readsAsNumbers = (rows: Row[], key: string): boolean =>
  rows.some((row) => toNumber(row[key]) !== null) &&
  rows.every((row) => toNumber(row[key]) !== null || BLANK.test(String(row[key] ?? "")));

/** Number strings that name rather than measure: a code with a leading zero, a phone-length run, years. */
const readsAsLabels = (rows: Row[], key: string): boolean => {
  const values = rows.map((row) => String(row[key] ?? "").trim()).filter((v) => !BLANK.test(v));
  return (
    values.some((v) => /^0\d|^\d{7,}$/.test(v)) || values.every((v) => /^(19|20)\d\d$/.test(v))
  );
};

/** The category key, defaulting to the first text column, before one of number strings. */
export const categoryOf = (rows: Row[], x?: string | null): string => {
  if (x) return x;
  const first = rows[0] ?? {};
  const text = Object.keys(first).filter((k) => typeof first[k] === "string");
  return text.find((k) => !readsAsNumbers(rows, k)) ?? text[0] ?? Object.keys(first)[0] ?? "";
};

/** Value keys, defaulting to every column of numbers, or of number strings that are not labels. */
export const seriesOf = (rows: Row[], category: string, series?: string[] | null): string[] => {
  if (series?.length) return series;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((k) => k !== category);
  const numbers = keys.filter((k) => rows.some((row) => typeof row[k] === "number"));
  if (!numbers.length) {
    const read = keys.filter((k) => readsAsNumbers(rows, k));
    const measures = read.filter((k) => !readsAsLabels(rows, k));
    return measures.length ? measures : read;
  }
  // Number strings come after the real numbers, so a pie's value and series colours stay put.
  const strings = keys.filter(
    (k) => !numbers.includes(k) && readsAsNumbers(rows, k) && !readsAsLabels(rows, k),
  );
  return [...numbers, ...strings];
};

/** Each row with its category and the chosen series only, so unrelated columns are not drawn. */
export const narrow = (rows: Row[], category: string, series: string[]): Row[] =>
  rows.map((row) => {
    const out: Row = { [category]: row[category] ?? "" };
    for (const key of series) out[key] = toNumber(row[key]);
    return out;
  });

/** The series in narrowed rows, in the order their colours follow. */
export const seriesIn = (rows: Row[], category: string) =>
  [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => key !== category);

const CHART_KEYS = [
  "intelligentChart1",
  "intelligentChart2",
  "intelligentChart3",
  "intelligentChart4",
  "intelligentChart5",
  "intelligentChart6",
] as const;

/** `count` colours from the middle of a palette outwards, as react-components' charts pick them. */
function spread(palette: string[], count: number): string[] {
  const middle = Math.floor(palette.length / 2);
  if (count === 1) return [palette[middle]];
  if (count === 2)
    return [palette[Math.max(middle - 1, 0)], palette[Math.min(middle + 1, palette.length - 1)]];
  const first = middle - Math.floor((count - 1) / 2);
  return Array.from({ length: count }, (_, i) => palette.at((first + i) % palette.length)!);
}

/**
 * The theme's chart colours for the `shown` series, in order: series 1 gets chart colour 1, as in
 * the original Intelligent UI app, repeating after six. The palette has a colour for each series
 * the program `asked` for, which are more when it names one twice.
 */
export function seriesColors(
  theme: IntelligentTheme | undefined,
  asked: number,
  shown = asked,
): string[] {
  const source = theme ?? defaultLightTheme;
  const colors = CHART_KEYS.map((key) => source[key] ?? defaultLightTheme[key] ?? "#0285ff");
  const palette = Array.from({ length: Math.max(asked, 1) }, (_, i) => colors[i % colors.length]);
  // An even number above two would start one along: turned back, each lands on its own series.
  if (palette.length > 2 && palette.length % 2 === 0) palette.unshift(palette.pop()!);
  return spread(palette, shown);
}
