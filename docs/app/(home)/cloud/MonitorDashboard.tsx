import {
  ArrowUp,
  Ban,
  CircleAlert,
  Layers,
  Puzzle,
  ServerCrash,
  Shapes,
  SquareDashed,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { ErrorsNav } from "./ErrorsNav";
import styles from "./MonitorDashboard.module.css";
import { RecoverySankey } from "./RecoverySankey";

/* A still of the Monitor dashboard for the Monitor card: one fictional app's
   last 30 days. The figures reconcile with each other and with the page:
   7.0% of requests hit an error, and Autofix repaired 99% of the ones it
   could. Every series is seeded, so the picture is the same on every render. */

const DAYS = 30;
const TOTAL = 48_320;

type Tone = "neutral" | "failed" | "recoverable" | "recovered";

/* The five error types. Failed types can't be repaired; the rest can, and
   `recovered` is how many were. They sum to the cards above them:
   failed 1,208, recoverable 2,174, recovered 2,153. */
const TYPES: {
  code: string;
  what: string;
  Icon: LucideIcon;
  count: number;
  recovered: number;
  seed: number;
}[] = [
  /* Unrecoverable (none fixed) sum to 1,208; the rest to 2,174, of which
     2,153 fixed: the cards' figures. */
  {
    code: "truncated-stream",
    what: "Responses ended without a completion signal",
    Icon: CircleAlert,
    count: 742,
    recovered: 0,
    seed: 11,
  },
  {
    code: "type-mismatch",
    what: "Values failed the component schema",
    Icon: Shapes,
    count: 712,
    recovered: 705,
    seed: 23,
  },
  {
    code: "unknown-component",
    what: "Output referenced unregistered components",
    Icon: Puzzle,
    count: 486,
    recovered: 481,
    seed: 37,
  },
  {
    code: "orphaned",
    what: "Statements never reached the root",
    Icon: Unlink,
    count: 418,
    recovered: 414,
    seed: 41,
  },
  {
    code: "missing-prop",
    what: "Cards rendered without a required title",
    Icon: SquareDashed,
    count: 326,
    recovered: 323,
    seed: 47,
  },
  {
    code: "null-required",
    what: "Required props came back null",
    Icon: Ban,
    count: 232,
    recovered: 230,
    seed: 59,
  },
  {
    code: "rate-limited",
    what: "Requests hit an account limit",
    Icon: CircleAlert,
    count: 204,
    recovered: 0,
    seed: 53,
  },
  {
    code: "provider-unavailable",
    what: "The provider answered 503",
    Icon: ServerCrash,
    count: 168,
    recovered: 0,
    seed: 61,
  },
  {
    code: "context-overflow",
    what: "The prompt ran past the context window",
    Icon: Layers,
    count: 94,
    recovered: 0,
    seed: 67,
  },
];

const MAX_COUNT = Math.max(...TYPES.map((t) => t.count));

const FAILED = TYPES.filter((t) => t.recovered === 0).reduce((n, t) => n + t.count, 0);
const RECOVERABLE = TYPES.filter((t) => t.recovered > 0).reduce((n, t) => n + t.count, 0);
const RECOVERED = TYPES.reduce((n, t) => n + t.recovered, 0);

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`;

/* A small seeded generator, so the lines are irregular but fixed. */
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

/* Thirty days that climb toward today, with noise and a few spikes. */
function series(seed: number, { ramp = 0.6, noise = 0.35, spikes = 2 } = {}) {
  const r = random(seed);
  const peaks = new Map(
    Array.from({ length: spikes }, () => [Math.floor(r() * (DAYS - 4)) + 2, 1.2 + r() * 1.6]),
  );
  return Array.from({ length: DAYS }, (_, i) => {
    const trend = 1 + (ramp * i) / (DAYS - 1);
    return trend * (1 + (r() - 0.5) * noise) + (peaks.get(i) ?? 0);
  });
}

const TOTAL_SERIES = series(5, { ramp: 0.9, noise: 0.3, spikes: 2 });
const FAILED_SERIES = series(9, { ramp: 0.1, noise: 0.2, spikes: 3 });
const RECOVERABLE_SERIES = series(17, { ramp: 0.5, noise: 0.6, spikes: 2 });
const RECOVERED_SERIES = RECOVERABLE_SERIES.map((v, i) => v * (0.98 + ((i * 7) % 3) * 0.005));

/* One fine pattern per series, so they read apart beyond colour: lines for
   the total, a hatch for failures, dots for recoverable, the hatch the other
   way for recovered. */
function Pattern({ id, tone }: { id: string; tone: Tone }) {
  const ink = { stroke: "currentColor", strokeWidth: 1 };
  if (tone === "recoverable") {
    return (
      <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="0.8" fill="currentColor" />
      </pattern>
    );
  }
  if (tone === "neutral") {
    return (
      <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse">
        <line x1="0" y1="2" x2="4" y2="2" {...ink} />
      </pattern>
    );
  }
  return (
    <pattern
      id={id}
      width="4"
      height="4"
      patternUnits="userSpaceOnUse"
      patternTransform={`rotate(${tone === "failed" ? 45 : -45})`}
    >
      <line x1="0" y1="0" x2="0" y2="4" {...ink} />
    </pattern>
  );
}

function Spark({ data, tone, id }: { data: number[]; tone: Tone; id: string }) {
  const w = 120;
  const h = 36;
  const max = Math.max(...data);
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - 2 - (v / max) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg
      className={styles.spark}
      data-tone={tone}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
    >
      <defs>
        <Pattern id={`${id}-p`} tone={tone} />
        {/* Measured from zero, so the area has body; it fades out at the axis. */}
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}-m`}>
          <rect width={w} height={h} fill={`url(#${id}-g)`} />
        </mask>
      </defs>
      <g mask={`url(#${id}-m)`}>
        <polygon
          points={`0,${h} ${points.join(" ")} ${w},${h}`}
          fill="currentColor"
          fillOpacity="0.07"
        />
        <polygon
          points={`0,${h} ${points.join(" ")} ${w},${h}`}
          fill={`url(#${id}-p)`}
          fillOpacity="0.6"
        />
      </g>
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/* Each figure: its value and, in a chip of its tone, the rate that
   matters (growth for the total, share of requests for the error kinds,
   share of the recoverable for what was recovered). */

const STATS: {
  label: string;
  value: string;
  rate: string;
  tone: Tone;
  data: number[];
}[] = [
  {
    label: "Total requests",
    value: fmt(TOTAL),
    rate: "18.4%",
    tone: "neutral",
    data: TOTAL_SERIES,
  },
  {
    label: "Non-recoverable",
    value: fmt(FAILED),
    rate: pct(FAILED, TOTAL),
    tone: "failed",
    data: FAILED_SERIES,
  },
  {
    label: "Recoverable",
    value: fmt(RECOVERABLE),
    rate: pct(RECOVERABLE, TOTAL),
    tone: "recoverable",
    data: RECOVERABLE_SERIES,
  },
  {
    label: "Recovered",
    value: fmt(RECOVERED),
    rate: pct(RECOVERED, RECOVERABLE),
    tone: "recovered",
    data: RECOVERED_SERIES,
  },
];

/* The page's Errors header with Autofix open; `bare` leaves it out, for a
   host that draws its own (the hero's console). */
export function MonitorDashboard({ bare = false }: { bare?: boolean }) {
  return (
    <div className={styles.dash}>
      {bare ? null : <ErrorsNav active={1} className={styles.top} />}

      <div className={styles.stats}>
        {STATS.map((stat) => (
          <div key={stat.label} className={styles.stat}>
            <div className={styles.statCopy}>
              <span className={styles.statLabel}>{stat.label}</span>
              <span className={styles.statValue}>
                {stat.value}
                <span className={styles.statRate} data-tone={stat.tone}>
                  {stat.tone === "neutral" ? <ArrowUp size={11} strokeWidth={2.5} /> : null}
                  {stat.rate}
                </span>
              </span>
            </div>
            <Spark data={stat.data} tone={stat.tone} id={`dash-${stat.tone}`} />
          </div>
        ))}
      </div>

      {/* Where the errors went, under the cards that count them. */}
      <RecoverySankey />

      {/* Every error type as a table: what it is, its 30 days, how many,
          how many Autofix recovered and at what rate, and the split. */}
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <span className={styles.panelTitle}>Error types</span>
          <span className={styles.segments}>
            <span data-active="">All</span>
            <span>Recoverable</span>
            <span>Non-recoverable</span>
          </span>
        </div>
        <div className={styles.typesHead}>
          <span>Type</span>
          <span data-col="trend">Last 30 days</span>
          <span data-col="num">Errors</span>
          <span data-col="num">Recovered</span>
          <span data-col="rate">Rate</span>
          <span />
        </div>
        <ul className={styles.types}>
          {TYPES.map((type) => {
            const failed = type.count - type.recovered;
            const tone: Tone = type.recovered > failed ? "recovered" : "failed";
            return (
              <li key={type.code}>
                <span className={styles.typeName}>
                  <type.Icon size={15} className={styles.typeIcon} />
                  <span className={styles.typeCopy}>
                    <span className={styles.typeCode}>{type.code}</span>
                    <span className={styles.typeWhat}>{type.what}</span>
                  </span>
                </span>
                <span data-col="trend">
                  <Spark
                    data={series(type.seed, { ramp: 0.3, noise: 0.5, spikes: 2 })}
                    tone={tone}
                    id={`dash-${type.code}`}
                  />
                </span>
                <span data-col="num" className={styles.num}>
                  {fmt(type.count)}
                </span>
                <span data-col="num" className={styles.num} data-tone="recovered">
                  {type.recovered ? fmt(type.recovered) : "–"}
                </span>
                <span data-col="rate" className={styles.num} data-tone={tone}>
                  {type.recovered ? pct(type.recovered, type.count) : "0%"}
                </span>
                <span
                  className={styles.track}
                  style={{ width: `${(type.count / MAX_COUNT) * 100}%` }}
                >
                  {type.recovered > 0 ? (
                    <span data-tone="recovered" style={{ flexGrow: type.recovered }} />
                  ) : null}
                  {failed > 0 ? <span data-tone="failed" style={{ flexGrow: failed }} /> : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
