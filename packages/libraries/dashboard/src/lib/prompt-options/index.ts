import type { ComponentGroup } from "@openuidev/react-lang";
import { FORMAT_PRESETS } from "../../shared/format";
import { WIDTHS } from "../../shared/schema";
import { isRegistered } from "../defineComponents";

/**
 * His prompt groups and notes (library.ts), written out in full once. A group shows only the
 * components registered so far and is left out while it has none, and a note that names
 * components not registered yet waits for them. Once every group ticket has landed the prompt
 * is his, word for word, and no group ticket needs to edit this file.
 */
type Note = string | { text: string; needs: string[] } | (() => string | null);

type PromptGroup = { name: string; components: string[]; notes: Note[] };

const all = (names: string[]) => names.every(isRegistered);

/** "Give previous-period values wherever they exist (…)": lists only components that exist. */
function previousValuesNote() {
  const takers = ["Kpi", "Stat", "Series", "Funnel", "Leaderboard", "GeoMap"].filter(isRegistered);
  const toggle = isRegistered("CompareToggle")
    ? " Add a CompareToggle only when a chart, Funnel or Goal has previous values for it to switch on: the change on a Kpi, Stat or Leaderboard shows without one."
    : "";
  return `Give previous-period values wherever they exist (${takers.join(", ")}).${toggle}`;
}

/** Page order: the answer, then what explains it, then detail; names a Table for detail once it exists. */
function pageOrderNote() {
  const detail = isRegistered("Table") ? ", such as a Table" : "";
  return `Page order: a lead Section titled "" with one Kpis strip of up to 6 headline numbers (fewer when the request has fewer) and the views that answer the request. Then what explains or qualifies the answer, then detail to explore${detail}. Don't size Kpis: the strip lays them out. A number that needs a chart beside it is a Card with a Stat.`;
}

const PROMPT_GROUPS: PromptGroup[] = [
  {
    name: "Structure",
    components: ["Dashboard", "Section", "Row", "Card"],
    notes: [
      `Shared argument types: Format = ${FORMAT_PRESETS.map((preset) => `"${preset}"`).join(" | ")}, or {type, currency?, decimals?, prefix?, suffix?} to override, e.g. {type: "number", suffix: " seats"}. Width = ${WIDTHS.map((width) => `"${width}"`).join(" | ")}. GoodWhen = "up" | "down" | "neutral": which direction of change is good news.`,
      'Numbers are raw with a Format; never formatted strings like "$1.2K" or "12%". percent values are already percentages (18.4 = 18.4%); ratio is for fractions; duration is seconds, ms milliseconds, days days. A Kpi\'s text value is for words (a plan, a status, a version), never a number.',
      'Always put the currency code in a money Format, "USD" by default: {type: "currency-compact", currency: "USD"}. When the request, a tool or a field (amount_sek) names another currency, use its code in every money Format.',
      {
        text: "A pluck reads one column across a list of rows: where a Query result r holds its rows as objects in r.rows, r.rows.day is every row's day, so TimeSeries(r.rows.day, [Series(\"Events\", r.rows.events)]). Read each tool's result in the shape that tool describes, and ask a query for exactly the rows and columns a card shows.",
        needs: ["TimeSeries", "Series"],
      },
      'To skip an optional argument before one you need, pass null: Kpi("Signups", 2227, "number", null, null, "New accounts").',
      pageOrderNote,
      {
        text: "Charts are grouped below by the question they answer: Trends (over time), Comparison (across categories), Composition (part of a whole), Flow (between stages), Relationships (two measures or axes), Maps (by place). Pick the group by the question, then the chart. TimeSeries and Bars have one value axis, so their series share a unit and a similar scale. For different units, or one series flattening another, use separate charts, neighbouring Table columns, or a Scatter of one against the other.",
        needs: ["TimeSeries", "Bars", "Donut", "Funnel", "Scatter", "GeoMap"],
      },
    ],
  },
  {
    name: "Filters",
    components: [
      "FilterBar",
      "PeriodPicker",
      "DateRangeFilter",
      "ChipFilter",
      "SelectFilter",
      "MultiSelectFilter",
      "SearchFilter",
      "CompareToggle",
    ],
    notes: [
      'Option = {value: string, label?: string}. A SelectFilter\'s or MultiSelectFilter\'s options may hold a list of Options beside fixed ones, read as one list: [{value: "all", label: "All regions"}, regionOptions].',
      "One FilterBar first, for dashboard-wide filters only: date filter first, then segments several cards read (plan, region), then CompareToggle, and SearchFilter last.",
      "A switch that changes only one card, such as what it's broken down by (channel or referring domain; device, browser or OS) or which metric it plots, belongs in that Card's controls, not the FilterBar. Its $variable feeds only that card's Query or data.",
      "Unless the request says the reader won't click (a wall screen, an emailed or printed report), give the filters it implies: activity over time gets a date filter, when a tool or the written data can follow it, opened on the period asked about. A request about one item out of many (one product, one region) gets a SelectFilter opened on that item; items the request compares stay side by side in one chart. With no clicking, add no filters, card controls or CompareToggle, and build every view for the period asked about.",
      "Besides the date, give a filter for a segment the data has and readers commonly slice by (such as a site, country, device, channel or plan) when several cards would follow it, opened on all of them.",
      "A segment filter's options are values the data holds, read from a tool result. When that tool fails while you build, leave the filter out rather than guess its options.",
      'An "All" option shows every segment together: written data keyed by $region needs an "all" entry with the totals across regions, and a tool gets no segment filter for it ({region: $region == "all" ? null : $region}), never "all" as a segment.',
      "A filter must change what is shown, but only cards whose numbers depend on it read it; point-in-time or cross-segment cards can ignore it. With data written into the program, key values by option: data[$period].mrr (nest keys for two filters: data[$period][$channel].signups).",
    ],
  },
  {
    name: "Metrics",
    components: [
      "Kpis",
      "Kpi",
      "Trend",
      "Progress",
      "Split",
      "States",
      "Stat",
      "KeyValues",
      "KeyValue",
      "Goal",
    ],
    notes: [
      previousValuesNote,
      'Set goodWhen "down" for metrics where lower is better: costs, CAC, churn, latency, errors.',
      'The change beside a value is a percent change for amounts (+12.4%), but for a rate (format "percent" or "ratio") it is the difference in points: a conversion rate of 3.2 against 2.9 shows "+0.3 pts". So previous is always the earlier value itself, never a change, and a change you show yourself (a delta Column) has no "percent" format unless it is a change in a rate.',
      {
        text: "A Kpi's chart adds what its number can't say: Progress for a target, Trend for direction, Split for what a total is made of. Leave it out when it would only decorate, unless the request asks for it.",
        needs: ["Kpi", "Trend", "Progress", "Split"],
      },
    ],
  },
  {
    name: "Tables",
    components: ["Table", "Column"],
    notes: [
      "Table for several measures per row; Columns pick how each cell draws. Readers sort by any column, so one Table can show both ends of a ranking; use two lists only when the request asks for them or the reader won't click.",
    ],
  },
  // Charts are grouped by the question they answer, the same groups as the library's pages.
  {
    name: "Trends",
    components: ["TimeSeries", "Series", "Reference", "Marker", "SmallMultiples", "StatusTimeline"],
    notes: [
      'How a measure moves over time → TimeSeries (events → markers; share over time → stacked "percent"; projections → forecastFrom). Many series of one measure → SmallMultiples. Up, degraded or down per service over time → StatusTimeline.',
    ],
  },
  {
    name: "Comparison",
    components: ["Bars", "Leaderboard", "Dumbbell", "Distribution", "Intervals"],
    notes: [
      "Values across categories → Bars (variance around zero → diverging). A ranked top-N list to read → Leaderboard. Before → after per category → Dumbbell. Spread of values → Distribution. Estimates with uncertainty → Intervals.",
    ],
  },
  {
    name: "Composition",
    components: ["Donut", "SegmentedBar", "Treemap", "Waterfall"],
    notes: [
      "Part of a whole → Donut when the total is the headline, SegmentedBar for a compact strip; both take up to 8 parts. Treemap for many or nested parts. How a total moved → Waterfall.",
    ],
  },
  {
    name: "Flow",
    components: ["Funnel", "Flow"],
    notes: [
      "Ordered conversion steps → Funnel; start it at the first meaningful step (signup started), not raw traffic, and show traffic as a Kpi. Paths between stages → Flow.",
    ],
  },
  {
    name: "Relationships",
    components: ["Scatter", "Heatmap", "Cohorts"],
    notes: [
      "Two measures per item → Scatter. Magnitude across two categorical axes → Heatmap. Retention by cohort → Cohorts.",
    ],
  },
  {
    name: "Maps",
    components: ["GeoMap", "PointMap"],
    notes: ["By country or US state → GeoMap. At places such as stores or cities → PointMap."],
  },
];

function noteText(note: Note): string | null {
  if (typeof note === "string") return note;
  if (typeof note === "function") return note();
  return all(note.needs) ? note.text : null;
}

export { examples } from "./examples";
export { additionalRules, promptOptions } from "./promptOptions";

/** The prompt groups for the components registered so far. */
export function promptGroups(): ComponentGroup[] {
  return PROMPT_GROUPS.flatMap((group) => {
    const components = group.components.filter(isRegistered);
    if (!components.length) return [];
    const notes = group.notes.map(noteText).filter((note): note is string => note !== null);
    return [{ name: group.name, components, notes }];
  });
}
