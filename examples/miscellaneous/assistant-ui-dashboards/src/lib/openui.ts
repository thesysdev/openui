import { promptOptions } from "@openuidev/dashboard-library";
import { OpenUIClient } from "@openuidev/server";
import spec from "../generated/spec.json";
import { dataTools, osv } from "./data";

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
// it, and where its data comes from: our npm and GitHub data tools, and the OSV MCP server's
// tools. Its interpreter runs those tools for the browser. Tool rounds stay at the default, so
// the dashboard model checks each query on the real data while it builds.
export const dashboards = openui.defineDashboard({
  // The specification `npm run generate` writes from src/library.ts, so the server never loads
  // the React components the browser renders with.
  library: spec,
  model: process.env.OPENUI_DASHBOARD_MODEL || "google/gemini-4-neon-free",
  reasoningEffort: "low",
  tools: dataTools,
  mcp: osv,
  // What the dashboard model should know about this app: who reads the dashboards, and what the
  // data means. It goes with every build and edit; the chat's system prompt never reaches it.
  instructions: [
    "Dashboards about open-source JavaScript projects: npm packages, their GitHub repositories, and their known security advisories. They're read by developers choosing, maintaining or auditing dependencies.",
    "All data is live from public APIs: npm, GitHub and OSV.dev. npm downloads include CI and mirror installs, and end yesterday. GitHub counts open pull requests in open_issues. Dates are ISO strings in UTC.",
  ].join("\n"),
  // How to build with the dashboard library: its examples and rules, passed by field. Its
  // `promptOptions` object also carries `bindings`, which OpenUI Cloud refuses.
  promptOptions: {
    examples: promptOptions.examples,
    additionalRules: promptOptions.additionalRules,
  },
});
