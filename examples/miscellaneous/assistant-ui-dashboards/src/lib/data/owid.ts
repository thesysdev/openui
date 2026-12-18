import { ToolExecutionError, type DataTool } from "@openuidev/server";
import { z } from "zod";
import { cached } from "./cache";

// Our World in Data: charts on how countries change, such as GDP, population, life expectancy,
// CO2 or internet use, most of them yearly and going back decades. Each chart's data is a public
// CSV with no key. The tool loads a chart's whole CSV once, then filters it.
//
// The dashboard model builds without calling tools (toolChoice "none"), so it never sees a
// response before it writes a dashboard's scripts: the charts are listed here, and every chart
// comes back in the same shape, with its main column as `value`.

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
  if (response.status === 404) throw invalid("No such chart: use one of the listed slugs");
  if (!response.ok) {
    throw new ToolExecutionError(
      `Our World in Data answered ${response.status}`,
      "upstream_error",
      502,
    );
  }
  return response.text();
}

/** Charts checked to be yearly, by country, with one main column: slug, what it is, its unit. */
const CHARTS = [
  [
    "gdp-per-capita-worldbank",
    "GDP per person, adjusted for prices",
    "international-$ in 2021 prices",
  ],
  ["gdp-per-capita-growth", "Annual growth of GDP per person", "%"],
  ["population", "Population", "people"],
  ["life-expectancy", "Life expectancy at birth", "years"],
  ["child-mortality", "Child mortality before age 5", "deaths per 100 live births"],
  ["children-per-woman-un", "Fertility rate", "births per woman"],
  ["share-of-population-urban", "Share of people living in cities", "%"],
  ["inflation-of-consumer-prices", "Consumer price inflation", "annual %"],
  ["unemployment-rate", "Unemployment rate", "%"],
  ["gross-public-sector-debt-as-a-proportion-of-gdp", "Public debt", "% of GDP"],
  ["military-spending-as-a-share-of-gdp-sipri", "Military spending", "% of GDP"],
  ["co-emissions-per-capita", "CO2 emissions per person", "tonnes per person"],
  ["annual-co2-emissions-per-country", "CO2 emissions", "tonnes"],
  ["share-electricity-renewables", "Share of electricity from renewables", "%"],
  ["per-capita-energy-use", "Primary energy use per person", "kilowatt-hours per person"],
  [
    "share-of-the-population-with-access-to-electricity",
    "Access to electricity",
    "% of population",
  ],
  ["share-of-individuals-using-the-internet", "Internet use", "% of population"],
  ["international-tourist-trips", "Tourist arrivals from abroad", "arrivals"],
  [
    "oil-prices-inflation-adjusted",
    "Crude oil price, world, since 1861 (country OWID_WRL)",
    "constant 2025 US$ per cubic metre; 1 m³ = 6.29 barrels",
  ],
] as const;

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

type Column = { titleShort?: string; unit?: string };

/** A chart's title, its main column's unit, and all of its rows: [entity, code, year, value, ...]. */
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
    const main = meta.columns[header[3] ?? ""];
    return { title: meta.chart.title, unit: main?.unit ?? "", rows };
  });

/** A country: an ISO3 code. Regions and groups have no code, or an OWID_ one, except Kosovo. */
const isCountry = (code: string) => /^[A-Z]{3}$/.test(code) || code === "OWID_KOS";

const dataSchema = z.object({
  chart: z.string().describe('One of the listed chart slugs, such as "life-expectancy"'),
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
  owid_data: {
    description: [
      "Load an Our World in Data chart's yearly values, by country. Returns { title, unit, rows: [{ country, name, year, value }], truncated }: rows grouped by country, oldest year first, at most 5,000, so pass countries or years for long charts. value is null where a country has no figure that year.",
      "country is the ISO3 code. Countries report at different times, so take each country's latest year rather than one year for all. Map a dashboard date range to its years.",
      "Charts (slug: what it is, unit):",
      ...CHARTS.map(([slug, what, unit]) => `- ${slug}: ${what}, ${unit}`),
    ].join("\n"),
    parameters: z.toJSONSchema(dataSchema),
    output: {
      title: "Life expectancy",
      unit: "years",
      rows: [
        { country: "IND", name: "India", year: 2022, value: 72.0 },
        { country: "IND", name: "India", year: 2023, value: 72.0 },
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
      const { title, unit, rows } = await chart(slug, signal);
      const out = [];
      for (const [name = "", code = "", when = "", raw = ""] of rows) {
        if (wanted.size ? !wanted.has(code) : !isCountry(code)) continue;
        const year = Number(when.slice(0, 4));
        if ((from !== undefined && year < from) || (to !== undefined && year > to)) continue;
        const value = raw === "" ? null : Number(raw);
        out.push({ country: code, name, year, value: Number.isNaN(value) ? null : value });
      }
      return { title, unit, rows: out.slice(0, MAX_ROWS), truncated: out.length > MAX_ROWS };
    },
  },
};
