import { promptOptions } from "@openuidev/dashboard-library";
import { OpenUIClient } from "@openuidev/server";
import spec from "../generated/spec.json";
import { dataTools } from "./data";

// OpenUI Cloud, or your own deployment of it, such as a local stack at http://localhost:3102.
export const baseUrl = (process.env.THESYS_BASE_URL || "https://api.thesys.dev").replace(
  /\/+$/,
  "",
);

// Reads THESYS_API_KEY when it makes a request.
export const openui = new OpenUIClient({ baseUrl });

// No sign-in, so every browser shares one user. Use the signed-in user's id once you add auth.
export const userId = () => process.env.DEMO_USER_ID || "assistant-ui-dashboards-demo";

// One definition for every dashboard: its components, model, data tools and interpreter.
export const dashboards = openui.defineDashboard({
  // Written from src/library.ts by `npm run generate`, so the server never loads React.
  library: spec,
  model: process.env.OPENUI_DASHBOARD_MODEL || "google/gemini-4-neon-free",
  reasoningEffort: "low",
  tools: dataTools,
  toolChoice: "none",
  // Business context for the dashboard model, which never sees the chat's prompt.
  instructions: [
    "Dashboards about how markets move: currencies, crypto, gold, silver and oil, stock indices and big US stocks. They're read by students, journalists and analysts, who want the trend and how one thing compares with another.",
    "The data is a live broker feed: quotes change every few seconds, prices are mid prices rather than official closes, and daily candles go back 500 days at most. Times are UTC.",
    "To compare symbols with different prices, show each one's % change from the start of the period. Currencies quoted per US dollar (USDJPY, USDTRY) rise when the currency falls, so say which way is up.",
  ].join("\n"),
  // Passed by field: the library's `promptOptions` also carries `bindings`, which the API refuses.
  promptOptions: {
    examples: promptOptions.examples,
    additionalRules: promptOptions.additionalRules,
  },
});
