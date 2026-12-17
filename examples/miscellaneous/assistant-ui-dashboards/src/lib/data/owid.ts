import { ToolExecutionError, type DataTool } from "@openuidev/server";
import { z } from "zod";
import { cached } from "./cache";

// Our World in Data: about 14,000 charts on how countries change, such as GDP, population,
// life expectancy, CO2 or internet use, most of them yearly and going back decades. Each chart's
// data is a public CSV with no key. The tool loads a chart's whole CSV once, then filters it.

const SITE = "https://ourworldindata.org";
const TTL = 6 * 60 * 60_000;
const TIMEOUT_MS = 10_000;
const MAX_ROWS = 5000;

const invalid = (message: string) => new ToolExecutionError(message, "invalid_query", 400);

async function get(path: string, signal: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${SITE}${path}`, { signal: AbortSignal.any([signal, timeout]) });
  } catch (error) {
    throw new ToolExecutionError(
      timeout.aborted
        ? "Our World in Data didn't answer in 10 seconds"
        : `Couldn't reach Our World in Data: ${error instanceof Error ? error.message : String(error)}`,
      "upstream_unavailable",
      504,
    );
  }
  if (response.status === 404) throw invalid("No such chart: find its slug with owid_charts");
  if (!response.ok) {
    throw new ToolExecutionError(
      `Our World in Data answered ${response.status}`,
      "upstream_error",
      502,
    );
  }
  return response.text();
}

/** Every chart's slug, from the site's sitemap. */
const slugs = (signal: AbortSignal) =>
  cached("owid:charts", TTL, async () => {
    const xml = await get("/sitemap.xml", signal);
    return [...xml.matchAll(/\/grapher\/([a-z0-9-]+)</g)].map(([, slug]) => slug!);
  });

/** Splits CSV into rows of fields. Names such as "Less developed regions, excluding China" are quoted. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') ((field += '"'), i++);
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") (row.push(field), (field = ""));
    else if (char === "\n") (row.push(field), rows.push(row), (row = []), (field = ""));
    else if (char !== "\r") field += char;
  }
  if (field || row.length) (row.push(field), rows.push(row));
  return rows;
}

type Column = { titleShort?: string; unit?: string; shortUnit?: string };

/** A chart's title and columns, and all of its rows: [entity, code, year or day, ...values]. */
const chart = (slug: string, signal: AbortSignal) =>
  cached(`owid:${slug}`, TTL, async () => {
    const query = "?v=1&csvType=full&useColumnShortNames=true";
    const [csv, metadata] = await Promise.all([
      get(`/grapher/${slug}.csv${query}`, signal),
      get(`/grapher/${slug}.metadata.json${query}`, signal),
    ]);
    const [header = [], ...rows] = parseCsv(csv);
    const meta = JSON.parse(metadata) as {
      chart: { title: string };
      columns: Record<string, Column>;
    };
    const columns = header.slice(3).map((name) => ({
      name,
      title: meta.columns[name]?.titleShort ?? name,
      unit: meta.columns[name]?.unit ?? "",
    }));
    return { title: meta.chart.title, time: header[2] ?? "year", columns, rows };
  });

/** A country: an ISO3 code. Regions and groups have no code, or an OWID_ one, except Kosovo. */
const isCountry = (code: string) => /^[A-Z]{3}$/.test(code) || code === "OWID_KOS";

const searchSchema = z.object({
  search: z
    .string()
    .describe('Words in the chart\'s slug, such as "life expectancy" or "co2 per capita"'),
});

const dataSchema = z.object({
  chart: z.string().describe('A chart slug from owid_charts, such as "life-expectancy"'),
  countries: z
    .array(z.string())
    .optional()
    .describe(
      'ISO3 codes, such as ["USA", "IND"], or "OWID_WRL" for the World. Leave out for every country, without regions or groups.',
    ),
  from: z.number().int().optional().describe("The first year"),
  to: z.number().int().optional().describe("The last year"),
});

export const owidTools: Record<string, DataTool> = {
  owid_charts: {
    description:
      'Find Our World in Data charts, to get the slug owid_data takes. Returns up to 30 slugs, shortest first, such as "life-expectancy" or "co-emissions-per-capita". Search with one or two plain words; slugs spell CO2 as "co" or "co2", so try both.',
    parameters: z.toJSONSchema(searchSchema),
    output: { charts: ["life-expectancy", "life-expectancy-vs-gdp-per-capita"] },
    execute: async (args, _context, { signal }) => {
      const parsed = searchSchema.safeParse(args ?? {});
      if (!parsed.success) throw invalid('Pass `search`, such as "life expectancy"');
      const words = parsed.data.search
        .toLowerCase()
        .split(/[\s-]+/)
        .filter(Boolean);
      const list = await slugs(signal);
      const matches = list.filter((slug) => words.every((word) => slug.includes(word)));
      matches.sort((a, b) => a.length - b.length);
      return { charts: matches.slice(0, 30) };
    },
  },
  owid_data: {
    description: [
      "Load an Our World in Data chart's values, by country. Returns { title, columns: [{ name, title, unit }], rows: [{ country, name, year, ...one value per column name }], truncated }, oldest year first.",
      "country is the ISO3 code. Most charts are yearly; a few are daily, with day (an ISO date) in place of year. Countries report at different times, so take each country's latest year rather than one year for all. Map a dashboard date range to its years.",
    ].join("\n"),
    parameters: z.toJSONSchema(dataSchema),
    output: {
      title: "Life expectancy",
      columns: [{ name: "life_expectancy_0", title: "Life expectancy", unit: "years" }],
      rows: [
        { country: "IND", name: "India", year: 2022, life_expectancy_0: 72.0 },
        { country: "IND", name: "India", year: 2023, life_expectancy_0: 72.0 },
      ],
      truncated: false,
    },
    execute: async (args, _context, { signal }) => {
      const parsed = dataSchema.safeParse(args ?? {});
      if (!parsed.success)
        throw invalid("Pass `chart`, and optionally `countries`, `from` and `to`");
      const { chart: slug, countries, from, to } = parsed.data;
      if (!/^[a-z0-9-]+$/.test(slug)) throw invalid(`"${slug}" isn't a chart slug`);
      const wanted = new Set(countries?.map((code) => code.trim().toUpperCase()));

      // The same chart within 6 hours, from any dashboard, loads once.
      const { title, time, columns, rows } = await chart(slug, signal);
      const out = [];
      for (const [name = "", code = "", when = "", ...values] of rows) {
        if (wanted.size ? !wanted.has(code) : !isCountry(code)) continue;
        const year = Number(when.slice(0, 4));
        if ((from !== undefined && year < from) || (to !== undefined && year > to)) continue;
        const row: Record<string, string | number | null> = {
          country: code,
          name,
          [time]: time === "year" ? year : when,
        };
        columns.forEach((column, i) => {
          const value = values[i] ?? "";
          row[column.name] =
            value === "" ? null : Number.isNaN(Number(value)) ? value : Number(value);
        });
        out.push(row);
      }
      return { title, columns, rows: out.slice(0, MAX_ROWS), truncated: out.length > MAX_ROWS };
    },
  },
};
