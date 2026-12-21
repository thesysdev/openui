"use client";

import { ArrowUpRight } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { BevelButton } from "../../components/Button/BevelButton";
import {
  CUSTOM_PRICING_FROM,
  DASHBOARD_USAGE,
  FREE_SEATS,
  PLANS,
  SEAT_PRICE,
  findRate,
  formatMoney,
  formatNumber,
  type RateKey,
} from "./new-pricing";
import styles from "./PricingEstimator.module.css";

type InputId = "seats" | "dash" | "web" | "image" | "interp" | "events";

const INPUTS: { group?: string; id: InputId; label: string; max: number; step: number }[] = [
  { group: "Team", id: "seats", label: "Seats", max: 50, step: 1 },
  { group: "Dashboards", id: "dash", label: "Dashboards", max: 2000, step: 10 },
  { group: "Tools", id: "web", label: "Web searches", max: 10000, step: 100 },
  { id: "image", label: "Image searches", max: 5000, step: 100 },
  { id: "interp", label: "Interpreter minutes", max: 5000, step: 50 },
  {
    group: "Ingestion",
    id: "events",
    label: "Events",
    max: 10000000,
    step: 100000,
  },
];

const DEFAULTS: Record<InputId, number> = {
  seats: 4,
  dash: 300,
  web: 2000,
  image: 500,
  interp: 200,
  events: 1000000,
};

const MIN: Partial<Record<InputId, number>> = { seats: 1 };

// Interpreter minutes one dashboard uses: tool calls between create turns, edits and views.
const MINUTES_PER_DASHBOARD =
  (DASHBOARD_USAGE.turns - 1) * DASHBOARD_USAGE.toolMinutes +
  DASHBOARD_USAGE.edits * DASHBOARD_USAGE.editMinutes +
  DASHBOARD_USAGE.views * DASHBOARD_USAGE.viewMinutes;

const PRO = PLANS.find((plan) => plan.id === "pro")!;
const STARTER = PLANS.find((plan) => plan.id === "starter")!;
const ENTERPRISE = PLANS.find((plan) => plan.id === "enterprise")!;

type PlanId = "starter" | "pro";

const PLAN_OPTIONS: { id: PlanId; label: string }[] = [
  { id: "starter", label: "Starter" },
  { id: "pro", label: "Pro" },
];

type Line = { label: string; used: number; billable: number; cost: number; key: RateKey };

function estimate(values: Record<InputId, number>, plan: PlanId) {
  const meters: [string, number, RateKey][] = [
    ["Dashboard creates", values.dash, "dashboards-create"],
    ["Dashboard edits", values.dash * DASHBOARD_USAGE.edits, "dashboards-edit"],
    ["Web searches", values.web, "web"],
    ["Image searches", values.image, "image"],
    ["Interpreter minutes", values.interp + values.dash * MINUTES_PER_DASHBOARD, "interp"],
    ["Ingested events", values.events, "events"],
  ];

  const lines: Line[] = [];
  let usage = 0;
  for (const [label, used, key] of meters) {
    const rate = findRate(key);
    const billable = Math.max(0, used - rate.free);
    if (billable > 0) {
      const cost = (billable / (rate.per ?? 1)) * rate.price;
      lines.push({ label, used, billable, cost, key });
      usage += cost;
    }
  }

  const seats = Math.max(1, Math.round(values.seats));
  const pro = plan === "pro";
  const seatCost = pro ? seats * SEAT_PRICE : 0;
  return { lines, usage, seats, pro, seatCost, total: usage + seatCost };
}

export function PricingEstimator() {
  const [values, setValues] = useState(DEFAULTS);
  const [plan, setPlan] = useState<PlanId>("pro");
  const set = (id: InputId, value: number) => {
    const next = Math.max(MIN[id] ?? 0, value || 0);
    // Starter allows up to FREE_SEATS seats; more moves the estimate to Pro.
    if (id === "seats" && next > FREE_SEATS) setPlan("pro");
    setValues((current) => ({ ...current, [id]: next }));
  };
  const choosePlan = (id: PlanId) => {
    setPlan(id);
    if (id === "starter")
      setValues((current) => ({ ...current, seats: Math.min(current.seats, FREE_SEATS) }));
  };

  const bill = estimate(values, plan);
  const custom = bill.total > CUSTOM_PRICING_FROM;
  const cta = custom ? ENTERPRISE : bill.pro ? PRO : STARTER;

  const groups: { title: string; inputs: typeof INPUTS }[] = [];
  for (const input of INPUTS) {
    if (input.group) groups.push({ title: input.group, inputs: [] });
    groups[groups.length - 1].inputs.push(input);
  }

  return (
    <div className={styles.estimator}>
      <div className={styles.controls}>
        {groups.map((group) => (
          <fieldset key={group.title} className={styles.group}>
            <legend className={styles.groupTitle}>{group.title}</legend>
            {group.title === "Team" ? (
              <div className={styles.planToggle} role="radiogroup" aria-label="Plan">
                {PLAN_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={plan === option.id}
                    className={styles.planOption}
                    onClick={() => choosePlan(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
            {group.inputs.map((input) => {
              const min = MIN[input.id] ?? 0;
              const value = values[input.id];
              const pct = ((Math.min(value, input.max) - min) / (input.max - min)) * 100;
              return (
                <div key={input.id} className={styles.field}>
                  <label htmlFor={`${input.id}-num`} className={styles.label}>
                    {input.label}
                    <input
                      id={`${input.id}-num`}
                      className={styles.number}
                      type="number"
                      inputMode="numeric"
                      min={min}
                      step={input.step}
                      value={value}
                      onChange={(event) => set(input.id, Number(event.target.value))}
                    />
                  </label>
                  <input
                    className={styles.range}
                    type="range"
                    aria-label={input.label}
                    min={min}
                    max={input.max}
                    step={input.step}
                    value={Math.min(value, input.max)}
                    style={{ "--pct": `${pct}%` } as CSSProperties}
                    onChange={(event) => set(input.id, Number(event.target.value))}
                  />
                </div>
              );
            })}
          </fieldset>
        ))}
      </div>

      <aside className={styles.output}>
        <div aria-live="polite">
          <div className={styles.totalLabel}>Estimated bill</div>
          {custom ? (
            <>
              <div className={styles.total}>Contact sales</div>
              <div className={styles.totalSub}>
                Bills above ${formatNumber(CUSTOM_PRICING_FROM)} a month get custom pricing.
              </div>
            </>
          ) : (
            <>
              <div className={styles.total}>
                {formatMoney(bill.total)}
                <small> /mo + LLM cost</small>
              </div>
              <div className={styles.totalSub}>
                {bill.pro ? "On Pro" : "On Starter"}, after free amounts
              </div>
            </>
          )}
        </div>

        {custom ? null : (
          <ul className={styles.lines}>
            <li>
              <span>
                {bill.pro ? "Pro seats" : "Starter seats"}
                <small>
                  {bill.pro
                    ? `${bill.seats} × $${SEAT_PRICE}`
                    : `${bill.seats} of ${FREE_SEATS} free`}
                </small>
              </span>
              <span>{formatMoney(bill.seatCost)}</span>
            </li>
            {bill.lines.length === 0 ? (
              <li className={styles.none}>
                <span>Everything is within the free amounts</span>
                <span>$0</span>
              </li>
            ) : null}
            {bill.lines.map((line) => {
              const rate = findRate(line.key);
              return (
                <li key={line.key}>
                  <span>
                    {line.label}
                    <small>
                      ({formatNumber(Math.round(line.used * 100) / 100)} − {formatNumber(rate.free)}{" "}
                      free) × {formatMoney(rate.price)}
                      {rate.per ? ` per ${formatNumber(rate.per)}` : ""}
                    </small>
                  </span>
                  <span>{formatMoney(line.cost)}</span>
                </li>
              );
            })}
          </ul>
        )}

        <BevelButton
          className={styles.cta}
          href={cta.href}
          external
          variant="primary"
          label={custom ? "Talk to sales" : cta.cta}
          badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
        />
        <p className={styles.note}>
          Model tokens are billed separately at provider rates, whether you buy them through us or
          bring your own keys.
        </p>
      </aside>
    </div>
  );
}
