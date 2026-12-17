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

// There is no sign-in, so every browser shares one local user, as in apps from `openui create`.
// Use the signed-in user's id instead when you add authentication: users read and edit only
// their own dashboards.
export const userId = () => process.env.DEMO_USER_ID || "assistant-ui-dashboards-demo";

// One definition for every dashboard: the components it's built from, the model that builds
// it, and where its data comes from: a SQL tool on Hacker News. Its interpreter runs that tool
// for the browser. Tool rounds stay at the default, so
// the dashboard model checks each query on the real data while it builds.
export const dashboards = openui.defineDashboard({
  // The specification `npm run generate` writes from src/library.ts, so the server never loads
  // the React components the browser renders with.
  library: spec,
  model: process.env.OPENUI_DASHBOARD_MODEL || "google/gemini-4-neon-free",
  reasoningEffort: "low",
  tools: dataTools,
  // What the dashboard model should know about this app: who reads the dashboards, and what the
  // data means. It goes with every build and edit; the chat's system prompt never reaches it.
  instructions: [
    "Dashboards about Hacker News: what's on the front page, which stories, topics, sites and people get attention, and how that changes over time. They're read by people who follow tech news, and by founders and marketers checking how their launches did.",
    "All data is Hacker News' own, from a public ClickHouse copy updated a few times a day. Scores and comment counts keep changing while a story is fresh. Dates are ISO strings in UTC.",
  ].join("\n"),
  // How to build with the dashboard library: its examples and rules, passed by field. Its
  // `promptOptions` object also carries `bindings`, which OpenUI Cloud refuses.
  promptOptions: {
    examples: promptOptions.examples,
    additionalRules: promptOptions.additionalRules,
  },
});
