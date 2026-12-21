import { KeyRound, Wallet } from "lucide-react";
import type { CSSProperties } from "react";
import {
  IllustratedFeature,
  IllustratedFeatures,
} from "../../components/IllustratedFeatures/IllustratedFeatures";
import styles from "./landing.module.css";
import type { ModelStats } from "./model-stats";

/* Models and billing: the model count over a marquee of the labs' marks in
   circles, then the dashboards page's feature cards in a row of three:
   your own keys, no markup, one balance. */

// One row of marks, each in its lab's colour, running left; the row holds
// its marks twice so the track loops without a seam. Colours are the labs'
// own, approximated; ink where a lab's mark is black.
const LABS = [
  "openai",
  "anthropic",
  "gemini",
  "meta",
  "mistral",
  "deepseek",
  "xai",
  "qwen",
  "nvidia",
  "microsoft",
  "perplexity",
  "cohere",
  "minimax",
  "zai",
  "moonshot",
  "ibm",
  "tencent",
  "bytedance",
  "reka",
  "upstage",
  "liquid",
  "arcee",
  "stepfun",
  "xiaomimimo",
];
const LAB_COLOR: Record<string, string> = {
  anthropic: "#d97757",
  gemini: "#4f7df3",
  meta: "#0866ff",
  mistral: "#fa520f",
  deepseek: "#4d6bfe",
  qwen: "#615ced",
  nvidia: "#76b900",
  microsoft: "#00a4ef",
  perplexity: "#20808d",
  cohere: "#ff7759",
  minimax: "#e2167e",
  ibm: "#0f62fe",
  tencent: "#0052d9",
  bytedance: "#3c8cff",
  upstage: "#805cfb",
  stepfun: "#005aff",
  xiaomimimo: "#ff6900",
};
const ROWS = [LABS];

function ModelMarquee() {
  return (
    <div className={styles.modelStrip}>
      <div className={styles.marquee} aria-hidden="true">
        {ROWS.map((row, r) => (
          <div key={r} className={styles.marqueeRow}>
            {[...row, ...row].map((lab, i) => (
              <span key={i} className={styles.marqueeCircle}>
                {/* --i repeats with the row, so both copies of a mark fade
                    together and the loop stays seamless. */}
                <span
                  style={
                    {
                      ...mask(lab),
                      "--mark": LAB_COLOR[lab],
                      "--i": i % row.length,
                    } as CSSProperties
                  }
                />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const mask = (icon: string) => ({ maskImage: `url(/brand-icons/models/${icon}.svg)` });

/* Each lab's mark in its own colour: the one place these panels take brand
   colour, so it reads as identity, not decoration. OpenAI's is its ink. */
const BRAND: Record<string, string> = {
  anthropic: "#d97757",
  gemini: "#4f7df3",
  meta: "#0866ff",
  mistral: "#fa520f",
};
const brand = (icon: string) => ({ ...mask(icon), "--mark": BRAND[icon] }) as CSSProperties;

export function Mark({ icon }: { icon: string }) {
  return <span className={styles.panelMark} style={brand(icon)} aria-hidden="true" />;
}

/* Three provider keys, each marked as the customer's own. One line a row:
   the lab and a chip, nothing else. */
function KeysPanel() {
  const rows = [
    { icon: "openai", name: "OpenAI", key: "sk-proj-••••4f2a" },
    { icon: "anthropic", name: "Anthropic", key: "sk-ant-••••91c0" },
    { icon: "gemini", name: "Google", key: "AIza••••7d3e" },
  ];
  return (
    <div className={`${styles.panel} ${styles.bleed} ${styles.keys}`} aria-hidden="true">
      <p className={styles.panelHead}>
        <span className={styles.spendName}>
          <span className={styles.headIcon}>
            <KeyRound size={12} strokeWidth={2} />
          </span>
          Provider keys
        </span>
      </p>
      {/* The keys are added one at a time, each connecting as it lands. */}
      {rows.map((r) => (
        <div key={r.name} className={styles.panelRow}>
          <Mark icon={r.icon} />
          <span className={styles.panelName}>
            {r.name}
            <small>{r.key}</small>
          </span>
          <span className={styles.chip} data-tone="key">
            Connected
          </span>
        </div>
      ))}
    </div>
  );
}

/* The same requests run twice, at the provider and through Gateway: the
   running cost climbs one request at a time, and the two stay equal. The
   cost is drawn by CSS counters, so the markup holds no number. */
function PricePanel({ price }: { price: NonNullable<ModelStats["price"]> }) {
  const rows = [
    { label: "Provider", tone: "list" },
    { label: "Gateway", tone: "gateway" },
  ];
  return (
    <div className={`${styles.panel} ${styles.bleed} ${styles.costs}`} aria-hidden="true">
      <p className={styles.panelHead}>
        <span className={styles.spendName}>
          <span className={styles.headIcon}>
            <Mark icon="anthropic" />
          </span>
          {price.name}
        </span>
        <span className={`${styles.chip} ${styles.pop}`} data-tone="key">
          0% markup
        </span>
      </p>
      {rows.map((r) => (
        <div key={r.label} className={styles.barRow} data-tone={r.tone}>
          <span className={styles.barLabel}>
            {r.label}
            <b className={styles.cost} />
          </span>
          <span className={styles.bar}>
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

/* A month's credits spent across three models, from one balance. The
   three amounts add up to the total. */
function BalancePanel() {
  const spend = [
    { icon: "openai", name: "GPT-6.2 Sol", amount: 112.3 },
    { icon: "anthropic", name: "Claude Sonnet 5.5", amount: 96.1 },
    { icon: "gemini", name: "Gemini 3.6 Flash", amount: 40 },
  ];
  const total = spend.reduce((sum, s) => sum + s.amount, 0);
  return (
    <div className={`${styles.panel} ${styles.bleed}`} aria-hidden="true">
      <p className={styles.panelHead}>
        <span className={styles.spendName}>
          <span className={styles.headIcon}>
            <Wallet size={12} strokeWidth={2} />
          </span>
          Credits this month
        </span>
      </p>
      <p className={styles.balance}>${total.toFixed(2)}</p>
      <div className={styles.split}>
        {/* Each model's share fills in turn, in its lab's colour. */}
        {spend.map((s, i) => (
          <span
            key={s.name}
            style={{ flexGrow: s.amount, "--mark": BRAND[s.icon], "--step": i } as CSSProperties}
          />
        ))}
      </div>
      {spend.map((s) => (
        <div key={s.name} className={styles.priceRow}>
          <span className={styles.spendName}>
            <Mark icon={s.icon} />
            {s.name}
          </span>
          <b>${s.amount.toFixed(2)}</b>
        </div>
      ))}
    </div>
  );
}

export function ModelCards({ stats }: { stats: ModelStats | null }) {
  return (
    <>
      <ModelMarquee />
      <IllustratedFeatures>
        <IllustratedFeature
          span="third"
          shader={false}
          title="Bring your own keys"
          description="Use your OpenAI, Anthropic, and Google keys on every plan, including Starter."
        >
          <KeysPanel />
        </IllustratedFeature>
        <IllustratedFeature
          span="third"
          shader={false}
          title="No markup"
          description="Tokens cost the provider's list price, with or without your own key."
        >
          {stats?.price ? <PricePanel price={stats.price} /> : null}
        </IllustratedFeature>
        <IllustratedFeature
          span="third"
          shader={false}
          title="One balance for every model"
          description="Pay for every model from one balance of credits, with a monthly spend limit."
        >
          <BalancePanel />
        </IllustratedFeature>
      </IllustratedFeatures>
    </>
  );
}
