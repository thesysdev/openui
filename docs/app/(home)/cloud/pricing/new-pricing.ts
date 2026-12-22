// New OpenUI Cloud pricing, launching January 5, 2027. All numbers on the page come from here.

export const SEAT_PRICE = 19;
export const FREE_SEATS = 2;
/** Estimated bills above this go to sales. */
export const CUSTOM_PRICING_FROM = 2000;

export type Plan = {
  id: "starter" | "pro" | "enterprise";
  name: string;
  /** Monthly price; null for custom. */
  price: number | null;
  unit?: string;
  fromPrice?: number;
  fit: string;
  base?: string;
  features: string[];
  cta: string;
  href: string;
  recommended?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    price: 0,
    fit: "The perfect starting place for your first agent. No credit card required.",
    features: [
      "Up to 2 seats",
      "Up to 2 apps",
      "Free amounts every month. A hard limit until you add a card",
      "Free models available",
      "Review included with every seat",
      "Monitor dashboard and Debug included",
      "Gateway and Autofix",
      "7 days of data retention",
      "Multiple API keys",
      "Organization-wide monthly budget",
      "Discord community support",
    ],
    cta: "Start for free",
    href: "https://console.thesys.dev/keys",
  },
  {
    id: "pro",
    name: "Pro",
    price: SEAT_PRICE,
    unit: "seat",
    fit: "For teams shipping agents to production.",
    base: "Starter",
    features: [
      "Unlimited seats",
      "Unlimited apps",
      "30 days of data retention",
      "Roles and permissions",
      "SOC 2 and security reports",
      "Email support",
    ],
    cta: "Get started",
    href: "https://console.thesys.dev/plans",
    recommended: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: null,
    fromPrice: 2000,
    fit: "Your VPC, platform SLAs, and a dedicated team.",
    base: "Pro",
    features: [
      "Custom pricing",
      "Custom retention",
      "Your VPC or self-host",
      "Dedicated support with SLAs and a shared Slack channel",
      "Solutions engineering",
    ],
    cta: "Talk to sales",
    href: "https://zcal.co/t/thesys/demo",
  },
];

export type RateKey =
  "autofix" | "dashboards-create" | "dashboards-edit" | "web" | "image" | "interp" | "events";

export type Rate = {
  key: RateKey;
  name: string;
  unit: string;
  price: number;
  /** Price is per this many units. */
  per?: number;
  free: number;
  freeLabel?: string;
  /** Small print under the name in the usage table. */
  note?: string;
};

export type RateGroup = {
  /** Omit to list the rates without a group header. */
  title?: string;
  note?: string;
  /** Rendered as a sub-group under the previous top-level group. */
  sub?: boolean;
  /** Rows with no metered price, shown as one spanning cell. */
  notes?: { name: string; text: string }[];
  rates: Rate[];
};

export const RATE_GROUPS: RateGroup[] = [
  {
    title: "Endpoints",
    rates: [],
  },
  {
    title: "Gateway",
    note: "OpenAI-compatible and free to use. Fixed responses are billed as Autofix, and events as Ingestion.",
    sub: true,
    notes: [
      {
        name: "Completions and Responses",
        text: "No markup on model token prices. You pay provider rates.",
      },
    ],
    rates: [],
  },
  {
    rates: [{ key: "autofix", name: "Autofix", unit: "fix", price: 0.005, free: 100 }],
  },
  {
    title: "Dashboards",
    note: "Each call has a platform fee plus the model tokens it uses.",
    sub: true,
    rates: [
      {
        key: "dashboards-create",
        name: "Create a dashboard",
        unit: "dashboard",
        price: 0.1,
        free: 20,
      },
      { key: "dashboards-edit", name: "Edit a dashboard", unit: "edit", price: 0.01, free: 100 },
    ],
  },
  {
    title: "Tools",
    note: "Billed in their own units. No platform fee, no model tokens.",
    rates: [
      { key: "web", name: "Web search", unit: "search", price: 0.004, free: 200 },
      { key: "image", name: "Image search", unit: "search", price: 0.005, free: 200 },
      {
        key: "interp",
        name: "Code interpreter",
        note: "Billed by the second, with a 1-second minimum per run.",
        unit: "minute",
        price: 0.0015,
        free: 100,
        freeLabel: "100 minutes",
      },
    ],
  },
  {
    title: "Ingestion",
    note: "Events sent through Gateway or the ingestion API. Each model call, LLM turn and response sent is one event.",
    rates: [
      {
        key: "events",
        name: "Events",
        unit: "events",
        per: 100000,
        price: 10,
        free: 10000,
        freeLabel: "10,000 events",
      },
    ],
  },
];

export function findRate(key: RateKey): Rate {
  for (const group of RATE_GROUPS) {
    const rate = group.rates.find((r) => r.key === key);
    if (rate) return rate;
  }
  throw new Error(`Unknown rate: ${key}`);
}

/** Feature matrix: Starter, Pro, Enterprise. */
/** true renders a check, false a dash, a string as text. */
export type FeatureValue = boolean | string;

export const FEATURES: { name: string; values: [FeatureValue, FeatureValue, FeatureValue] }[] = [
  { name: "Price", values: ["$0", `$${SEAT_PRICE} per seat a month`, "Custom"] },
  { name: "Seats", values: ["Up to 2", "Unlimited", "Custom"] },
  { name: "Apps", values: ["Up to 2", "Unlimited", "Unlimited"] },
  {
    name: "Free models",
    values: [true, true, true],
  },
  { name: "Review", values: [true, true, true] },
  { name: "Monitor dashboard", values: [true, true, true] },
  { name: "Autofix", values: [true, true, true] },
  { name: "Debug", values: [true, true, true] },
  {
    name: "Data retention",
    values: ["7 days", "30 days", "Custom"],
  },
  { name: "Roles and permissions", values: [false, true, true] },
  { name: "Organization monthly budget", values: [true, true, true] },
  { name: "Signable DPA", values: [false, "Standard", "Custom or redlined"] },
  { name: "SOC 2 and security reports", values: [false, true, true] },
  {
    name: "Support",
    values: ["Discord community", "Email", "Dedicated, with SLAs and a shared Slack channel"],
  },
  { name: "Solutions engineering", values: [false, false, true] },
  { name: "Deployment", values: ["Cloud", "Cloud", "Your VPC or self-host"] },
];

/** Edits assumed for one dashboard in the estimator. */
export const DASHBOARD_USAGE = {
  edits: 5,
};

export function formatNumber(n: number) {
  return n.toLocaleString("en-US");
}

export function formatMoney(n: number) {
  if (n >= 100) return `$${formatNumber(Math.round(n))}`;
  let s = n
    .toFixed(n < 0.01 ? 4 : n < 1 ? 3 : 2)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
  if (/\.\d$/.test(s)) s += "0";
  return `$${s}`;
}

export function formatRate(rate: Rate) {
  return `${formatMoney(rate.price)} per ${rate.per ? `${formatNumber(rate.per)} ` : ""}${rate.unit}`;
}
