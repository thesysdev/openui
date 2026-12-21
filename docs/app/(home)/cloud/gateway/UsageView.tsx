import type { CSSProperties } from "react";
import styles from "./UsageView.module.css";

/* The Console's usage page as a still: four cost stats, then the daily cost
   chart split by endpoint. One table of days feeds both, so the billed
   total is the sum of the bars. */

const ENDPOINTS = [
  { key: "completions", label: "Completions + Responses" },
  { key: "dashboards", label: "Dashboards" },
  { key: "slides", label: "Slides" },
  { key: "reports", label: "Reports" },
] as const;

// Dollars per day, 19 Nov to 19 Dec: [completions, dashboards, slides, reports].
const DAYS: [string, number[]][] = [
  ["19/11", [2.4, 0, 0, 0]],
  ["20/11", [51.2, 0, 0.6, 0]],
  ["21/11", [30.1, 0, 0, 0]],
  ["22/11", [44.6, 0, 0, 0.4]],
  ["23/11", [45.8, 0, 0, 0]],
  ["24/11", [69.4, 1.2, 0, 0]],
  ["25/11", [33.9, 29.6, 0, 0]],
  ["26/11", [52.7, 17.1, 0.8, 0]],
  ["27/11", [20.3, 7.9, 0, 0]],
  ["28/11", [13.6, 2.6, 0, 0]],
  ["29/11", [17.8, 1.9, 0, 0.5]],
  ["30/11", [15.9, 5.2, 0, 0]],
  ["1/12", [26.8, 8.7, 0, 0]],
  ["2/12", [40.6, 19.8, 0.9, 0]],
  ["3/12", [80.9, 21.6, 0, 0.7]],
  ["4/12", [39.2, 7.6, 0, 0]],
  ["5/12", [25.7, 0, 0, 0]],
  ["6/12", [20.1, 0.4, 0, 0]],
  ["7/12", [46.6, 0.5, 0, 0]],
  ["8/12", [45.2, 0.4, 0, 0]],
  ["9/12", [39.7, 0, 0, 0]],
  ["10/12", [39.3, 2.1, 0, 0]],
  ["11/12", [29.1, 0.5, 0, 0]],
  ["12/12", [14.2, 0, 0, 0]],
  ["13/12", [15.0, 0, 0, 0]],
  ["14/12", [26.7, 0, 0, 0]],
  ["15/12", [21.3, 0, 0, 0]],
  ["16/12", [18.9, 0.3, 0, 0]],
  ["17/12", [22.1, 8.9, 0, 0]],
  ["18/12", [14.8, 4.1, 0, 0]],
  ["19/12", [5.2, 1.06, 0, 0]],
];

const TOTALS = DAYS.map(([, v]) => v.reduce((a, b) => a + b, 0));
const BILLED = TOTALS.reduce((a, b) => a + b, 0);
const MAX = 120;

const money = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// A sparkline from a series, scaled to its own range in a 100 × 32 box.
function spark(series: number[]) {
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  return series
    .map((v, i) => {
      const x = (i / (series.length - 1)) * 100;
      const y = 30 - ((v - lo) / (hi - lo || 1)) * 26;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

// Per-token and per-call costs wobble day to day around their averages.
const wobble = (seed: number) =>
  TOTALS.map((_, i) => Math.sin(i * 1.7 + seed) + Math.sin(i * 0.6 + seed * 2) * 0.6);

const STATS = [
  { label: "Total billed cost", value: money(BILLED), note: "48.6%", trend: "down", line: TOTALS },
  { label: "Cost per 1M tokens", value: "$1.95", note: "Token charges only", line: wobble(1) },
  { label: "Avg cost per API call", value: "$0.04", note: "31.1%", trend: "up", line: wobble(4) },
];

export function UsageView() {
  return (
    <div className={styles.view}>
      <div className={styles.stats}>
        {STATS.map((s) => (
          <div key={s.label} className={styles.stat}>
            <div className={styles.statText}>
              <span className={styles.statLabel}>{s.label}</span>
              <b className={styles.statValue}>{s.value}</b>
              <span className={styles.statNote} data-trend={s.trend}>
                {s.trend === "down" ? "↓ " : s.trend === "up" ? "↑ " : ""}
                {s.note}
              </span>
            </div>
            <svg className={styles.spark} viewBox="0 0 100 32" preserveAspectRatio="none">
              <polyline points={spark(s.line)} />
            </svg>
          </div>
        ))}
      </div>

      <div className={styles.chartCard}>
        <div className={styles.chartTop}>
          <span className={styles.chartTitle}>Cost · Daily</span>
          <span className={styles.tabs}>
            {["Endpoint", "Tools", "Model", "API key"].map((t, i) => (
              <span key={t} data-active={i === 0 || undefined}>
                {t}
              </span>
            ))}
          </span>
          <span className={styles.legend}>
            {ENDPOINTS.map((e) => (
              <span key={e.key} data-series={e.key}>
                {e.label}
              </span>
            ))}
          </span>
        </div>

        <div className={styles.plot}>
          <div className={styles.axis}>
            {[120, 90, 60, 30, 0].map((v) => (
              <span key={v}>${v}</span>
            ))}
          </div>
          <div className={styles.bars}>
            {DAYS.map(([day, values]) => (
              <div key={day} className={styles.col}>
                <div className={styles.stack}>
                  {values.map((v, i) =>
                    v > 0 ? (
                      <i
                        key={ENDPOINTS[i].key}
                        data-series={ENDPOINTS[i].key}
                        style={{ "--h": `${(v / MAX) * 100}%` } as CSSProperties}
                      />
                    ) : null,
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className={styles.days}>
            {DAYS.map(([day], i) => (
              <span key={day}>{i % 2 === 0 ? day : ""}</span>
            ))}
          </div>
        </div>
        <p className={styles.foot}>
          Completions + Responses includes usage from before endpoint tracking.
        </p>
      </div>
    </div>
  );
}
