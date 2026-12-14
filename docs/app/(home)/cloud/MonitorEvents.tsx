import { Mark } from "@/components/charts/primitives";
import { ArrowUp, Component, TextAlignStart } from "lucide-react";
import type { CSSProperties } from "react";
import { ErrorsNav } from "./ErrorsNav";
import styles from "./MonitorEvents.module.css";
import { Reveal } from "./Reveal";

/* A still of Monitor's events view for the Monitor Dashboard card: an
   error log. The period as quiet bars with the spikes in red, one of them
   pinned to show what caused it; then the latest errors, a row each, read
   as a log: the error and what it means first, then where it happened,
   the time last. */

type Statement = { kind: "component" | "value"; name: string };

const MODELS = {
  gpt: { mark: "openai", name: "GPT-5 mini" },
  claude: { mark: "anthropic", name: "Claude Sonnet 5.5" },
  gemini: { mark: "google", name: "Gemini 3 Flash" },
} as const;

const EVENTS: {
  code: string;
  also?: number;
  message: string;
  statements?: Statement[];
  model: keyof typeof MODELS;
  endpoint: string;
  when: string;
}[] = [
  {
    code: "truncated-stream",
    message: "Stream ended before the root closed",
    model: "gpt",
    endpoint: "/v1/embed/chat/completions",
    when: "2m ago",
  },
  {
    code: "type-mismatch",
    message: "Value didn’t match the component’s schema",
    statements: [{ kind: "component", name: "HorizontalBarChart" }],
    model: "gemini",
    endpoint: "/v1/embed/responses",
    when: "14m ago",
  },
  {
    code: "orphaned",
    message: "Statements never reached the root",
    statements: [
      { kind: "value", name: "f1" },
      { kind: "value", name: "f2" },
      { kind: "value", name: "f3" },
    ],
    model: "gemini",
    endpoint: "/v1/embed/responses",
    when: "31m ago",
  },
  {
    code: "unknown-component",
    message: "PhotoGallery isn’t in the component library",
    statements: [{ kind: "component", name: "PhotoGallery" }],
    model: "claude",
    endpoint: "/v1/embed/chat/completions",
    when: "1h ago",
  },
  {
    code: "provider-unavailable",
    also: 1,
    message: "The provider answered 503",
    model: "gpt",
    endpoint: "/v1/embed/chat/completions",
    when: "2h ago",
  },
  {
    code: "null-required",
    also: 2,
    message: "A required prop came back null",
    statements: [{ kind: "component", name: "Page" }],
    model: "claude",
    endpoint: "/v1/embed/chat/completions",
    when: "4h ago",
  },
  {
    code: "type-mismatch",
    message: "Value didn’t match the component’s schema",
    statements: [{ kind: "component", name: "Card" }],
    model: "gemini",
    endpoint: "/v1/embed/responses",
    when: "5h ago",
  },
  {
    code: "orphaned",
    message: "Statements never reached the root",
    statements: [
      { kind: "value", name: "src1" },
      { kind: "value", name: "src2" },
    ],
    model: "gemini",
    endpoint: "/v1/embed/responses",
    when: "6h ago",
  },
  {
    code: "unknown-component",
    message: "MapView isn’t in the component library",
    statements: [{ kind: "component", name: "MapView" }],
    model: "gpt",
    endpoint: "/v1/embed/chat/completions",
    when: "7h ago",
  },
  {
    code: "truncated-stream",
    also: 1,
    message: "Stream ended before the root closed",
    model: "claude",
    endpoint: "/v1/embed/chat/completions",
    when: "9h ago",
  },
  {
    code: "type-mismatch",
    message: "Value didn’t match the component’s schema",
    statements: [{ kind: "component", name: "LineChart" }],
    model: "gpt",
    endpoint: "/v1/embed/responses",
    when: "11h ago",
  },
  {
    code: "missing-prop",
    message: "Card is missing its required title",
    statements: [{ kind: "component", name: "Card" }],
    model: "gemini",
    endpoint: "/v1/embed/chat/completions",
    when: "13h ago",
  },
  {
    code: "orphaned",
    message: "Statements never reached the root",
    statements: [{ kind: "value", name: "tbl" }],
    model: "claude",
    endpoint: "/v1/embed/responses",
    when: "16h ago",
  },
];

/* Every error in the 30 days, in 120 buckets of 6 hours; they sum to the
   total in the chart's title. */
const BUCKETS = 120;
const HOURS = 6;
const ERRORS = 3_382;
const START = Date.UTC(2026, 10, 4);

/* A small seeded generator, so the bars are irregular but fixed. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Splits a total across weights in whole numbers that still sum to it. */
function apportion(weights: number[], total: number) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w / sum) * total);
  const out = exact.map(Math.floor);
  const short = total - out.reduce((a, b) => a + b, 0);
  exact
    .map((v, i) => [v - out[i], i] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, short)
    .forEach(([, i]) => out[i]++);
  return out;
}

/* Errors climb with traffic toward now. One burst builds to the pinned
   bucket (the tooltip's) and tails off after it, quicker up than down;
   a lone spike sits further on. */
const PINNED = 54;
const SPIKES = new Map([[88, 1.9]]);
const burst = (i: number) => {
  const d = i - PINNED;
  return Math.exp(-((d / (d < 0 ? 4 : 7)) ** 2));
};
const rand = random(19);
const weights = Array.from({ length: BUCKETS }, (_, i) => {
  const noise = 0.7 + rand() * 0.6;
  const trend = 1 + (0.8 * i) / (BUCKETS - 1);
  if (i === PINNED) return trend * 3.4;
  return trend * noise * (1 + 1.2 * burst(i)) * (SPIKES.get(i) ?? 1);
});
const HISTOGRAM = apportion(weights, ERRORS);
const PEAK = Math.max(...HISTOGRAM);

const pinnedAt = new Date(START + PINNED * HOURS * 3_600_000);
const PINNED_LABEL = `${pinnedAt.toLocaleDateString("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})}, ${String(pinnedAt.getUTCHours()).padStart(2, "0")}:00`;
/* Where the pinned bar's centre and top sit, as shares of the chart. */
const PINNED_X = `${((PINNED + 0.5) / BUCKETS) * 100}%`;
const PINNED_TOP = `${(HISTOGRAM[PINNED] / PEAK) * 100}%`;

/* The path in mono, its slashes faint. */
function Endpoint({ path }: { path: string }) {
  return (
    <span className={styles.endpoint}>
      {path
        .split("/")
        .filter(Boolean)
        .map((part) => (
          <span key={part}>
            <i>/</i>
            {part}
          </span>
        ))}
    </span>
  );
}

function Statements({ items }: { items?: Statement[] }) {
  if (!items?.length) return <span className={styles.empty}>—</span>;
  const shown = items.slice(0, 2);
  const more = items.length - shown.length;
  return (
    <>
      {shown.map((s) => (
        <span key={s.name} className={styles.chip}>
          {s.kind === "component" ? <Component size={11} /> : <TextAlignStart size={11} />}
          {s.name}
        </span>
      ))}
      {more ? <span className={styles.chip}>+{more}</span> : null}
    </>
  );
}

/* The page's Errors header with Monitor open; `bare` leaves it out, for a
   host that draws its own (the hero's console). */
export function MonitorEvents({ bare = false }: { bare?: boolean }) {
  return (
    <div className={styles.events}>
      {bare ? null : <ErrorsNav active={0} className={styles.top} />}

      {/* The period: its total, then every error as bars, edge to edge. */}
      <div className={styles.overview}>
        <div className={styles.summary}>
          <span className={styles.total}>3,382</span>
          <span className={styles.totalLabel}>errors</span>
          <span className={styles.trend}>
            <ArrowUp size={11} />
            9.6%
          </span>
        </div>
        <Reveal className={styles.chart}>
          <span
            className={styles.hover}
            style={{ left: `${(PINNED / BUCKETS) * 100}%`, width: `${100 / BUCKETS}%` }}
          />
          <div className={styles.bars}>
            {HISTOGRAM.map((count, i) => (
              <span
                key={i}
                className={styles.bar}
                data-pinned={i === PINNED ? "" : undefined}
                style={
                  {
                    height: `${(count / PEAK) * 100}%`,
                    "--i": i,
                    /* How close to the pinned bar, 1 beside it to 0 ten
                       buckets out: the fill darkens toward it. */
                    "--near": Math.max(0, 1 - Math.abs(i - PINNED) / 10) ** 1.6,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          {/* The spike, pinned: a one-line callout above the chart, a
              hairline down to the bar. */}
          <span className={styles.stem} style={{ left: PINNED_X, bottom: PINNED_TOP }} />
          <div className={styles.tip} style={{ left: PINNED_X }}>
            <span className={styles.tipCount}>
              <b>{HISTOGRAM[PINNED].toLocaleString("en-US")}</b> errors
            </span>
            <span className={styles.tipWhen}>{PINNED_LABEL}</span>
          </div>
        </Reveal>
        <div className={styles.span}>
          <span>30 days ago</span>
          <span>Now</span>
        </div>
      </div>

      {/* The log: the error and what it means, where it happened, when. */}
      <div className={styles.table}>
        <div className={styles.head}>
          <span>Error</span>
          <span data-col="statement">Statement</span>
          <span data-col="model">Model</span>
          <span data-col="endpoint">Endpoint</span>
          <span className={styles.timeHead}>Time</span>
        </div>
        {EVENTS.map((event, i) => {
          const model = MODELS[event.model];
          return (
            <div key={i} className={styles.row}>
              <span className={styles.error}>
                <span className={styles.codes}>
                  <code className={styles.code}>{event.code}</code>
                  {event.also ? <span className={styles.chip}>+{event.also}</span> : null}
                </span>
                <span className={styles.message}>{event.message}</span>
              </span>
              <span className={styles.chips} data-col="statement">
                <Statements items={event.statements} />
              </span>
              <span className={styles.model} data-col="model">
                <span className={styles.mark} data-mark={model.mark}>
                  <Mark id={model.mark} />
                </span>
                {model.name}
              </span>
              <span data-col="endpoint">
                <Endpoint path={event.endpoint} />
              </span>
              <span className={styles.time}>{event.when}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
