"use client";

import {
  AreaChart,
  BarChart,
  LineChart,
  PieChart,
  ScatterChart,
} from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import { defaultLightTheme, useIntelligentTheme } from "../../components/ThemeProvider";
import { ChartSchema, type ChartProps } from "./schema";

export * from "./schema";

type Row = Record<string, string | number | null>;

const rowsOf = (data: unknown): Row[] =>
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

/** The category key, defaulting to the first text column, before one of number strings. */
const categoryOf = (rows: Row[], x?: string): string => {
  if (x) return x;
  const first = rows[0] ?? {};
  const text = Object.keys(first).filter((k) => typeof first[k] === "string");
  return text.find((k) => !readsAsNumbers(rows, k)) ?? text[0] ?? Object.keys(first)[0] ?? "";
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

/** Value keys, defaulting to every column of numbers, or of number strings that are not labels. */
const seriesOf = (rows: Row[], category: string, series?: string[]): string[] => {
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

/** Narrow each row to the category plus the chosen series, so unrelated columns are not plotted. */
const narrow = (rows: Row[], category: string, series: string[]): Row[] =>
  rows.map((row) => {
    const out: Row = { [category]: row[category] ?? "" };
    for (const key of series) out[key] = toNumber(row[key]);
    return out;
  });

const CHART_KEYS = [
  "intelligentChart1",
  "intelligentChart2",
  "intelligentChart3",
  "intelligentChart4",
  "intelligentChart5",
  "intelligentChart6",
] as const;

/**
 * The theme's chart colours for `count` series, in order: series 1 gets chart colour 1, as in the
 * original Intelligent UI app, repeating after six. react-components spreads a palette out from
 * its middle (`getDistributedColors`): for an even count above 2 it starts one along, so the list
 * is turned back one place to land each colour on its own series.
 */
function seriesColours(theme: ReturnType<typeof useIntelligentTheme>, count: number): string[] {
  const source = theme?.theme ?? defaultLightTheme;
  const colours = CHART_KEYS.map((key) => source[key] ?? defaultLightTheme[key] ?? "#0285ff");
  const ordered = Array.from(
    { length: Math.max(count, 1) },
    (_, i) => colours[i % colours.length]!,
  );
  if (ordered.length > 2 && ordered.length % 2 === 0) ordered.unshift(ordered.pop()!);
  return ordered;
}

export const Chart = defineComponent({
  name: "Chart",
  props: ChartSchema,
  description:
    'Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: "percent" shows each slice as a share of the total, "number" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves.',
  component: function ChartComponent({ props }: { props: ChartProps }) {
    const theme = useIntelligentTheme();
    const rows = rowsOf(props.data);
    const category = categoryOf(rows, props.x);
    const series = seriesOf(rows, category, props.series);
    const height = typeof props.height === "number" ? props.height : undefined;

    if (!rows.length || !category) return null;

    // 1D: one slice per row, valued by the first series key. No height: PieChart gives it to the
    // box but not the pie, so a short one lets the pie spill over the content below.
    if (props.type === "pie" || props.type === "donut") {
      const value = series[0] ?? "";
      return (
        <PieChart
          data={rows.map((row) => ({ ...row, [value]: toNumber(row[value]) }))}
          categoryKey={category}
          dataKey={value}
          variant={props.type}
          format={
            props.format === "percent"
              ? "percentage"
              : props.format === "number"
                ? "number"
                : undefined
          }
          customPalette={seriesColours(theme, rows.length)}
          isAnimationActive={false}
        />
      );
    }

    if (props.type === "scatter") {
      // ScatterChart takes DATASETS ({ name, data: [{x, y}] }), not flat rows:
      // one dataset per series, each point pairing the category value with that
      // series' value. The category is numeric for scatter.
      const datasets = series.map((key) => ({
        name: key,
        data: rows
          .map((row) => ({ x: toNumber(row[category]), y: toNumber(row[key]) }))
          .filter(
            (point): point is { x: number; y: number } => point.x !== null && point.y !== null,
          ),
      }));
      return (
        <ScatterChart
          data={datasets}
          xAxisDataKey="x"
          yAxisDataKey="y"
          height={height}
          customPalette={seriesColours(theme, datasets.length)}
          isAnimationActive={false}
        />
      );
    }

    const data = narrow(rows, category, series);
    const common = {
      data,
      categoryKey: category,
      height,
      customPalette: seriesColours(theme, series.length),
      isAnimationActive: false,
    } as const;

    // Every chart fits its points into the width. into the width. The default scroll mode hides most of a long
    // series behind a sideways scroll with no cue.
    if (props.type === "line") return <LineChart {...common} condensed />;
    // AreaChart stacks unless told not to; like a bar chart, this one stacks only when asked.
    if (props.type === "area")
      return <AreaChart {...common} condensed stacked={props.stacked === true} />;
    return <BarChart {...common} condensed variant={props.stacked ? "stacked" : "grouped"} />;
  },
});
