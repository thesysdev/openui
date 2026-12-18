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
  // Build in one request, without calling the tools first: their descriptions list the data.
  toolChoice: "none",
  // Business context for the dashboard model, which never sees the chat's prompt.
  instructions: [
    "Dashboards about the world in numbers: how countries compare and change (economy, population, health, energy, climate, technology), and how markets move (currencies, crypto, gold and oil, indices and big stocks). They're read by students, journalists and analysts, who want the trend and how one thing compares with another.",
    "Country data comes from Our World in Data's charts (owid_ tools), which gather official sources such as the World Bank, the UN and the IEA. Most values are yearly; the latest year is often one or two years behind, and some countries miss years. Say each chart's unit, and the year a value is from.",
    "Market data (market_ tools) is a live broker feed: quotes change every few seconds, prices are mid prices rather than official closes, and daily candles go back 500 days at most. Times are UTC.",
    "To compare the two, link a currency to its country (USDTRY to Turkey, EURUSD to the euro area's largest economies), and set a price's change over the last 12 months beside the country's latest yearly value. Say which year each side is from, and convert units before comparing, such as cubic metres to barrels.",
  ].join("\n"),
  // Passed by field: the library's `promptOptions` also carries `bindings`, which the API refuses.
  promptOptions: {
    examples: promptOptions.examples,
    additionalRules: promptOptions.additionalRules,
  },
});
