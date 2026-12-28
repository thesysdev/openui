import { OpenUIApiError } from "../../core/errors";
import {
  callSignal,
  dualSchema,
  missing,
  stringProperty,
  type StringProperty,
} from "../../core/tools";
import type { ExecutionContext, ToolDefinition } from "../../interpreter/types";
import type {
  CreateDashboardParams,
  Dashboard,
  DashboardBuildOptions,
  DashboardStreamTool,
  DashboardStreamTools,
  DashboardTool,
  DashboardTools,
  DashboardToolsOptions,
  EditDashboardParams,
  GetDashboardParams,
} from "./types";

// The dashboard tools' copy, schemas and calls. All guidance for the model lives in the descriptions.

const TOOL_NAMES = {
  create: "create_dashboard",
  edit: "edit_dashboard",
  get: "get_dashboard",
} as const;

type ToolName = (typeof TOOL_NAMES)[keyof typeof TOOL_NAMES];
/** The tools that build: create and edit. */
type BuildName = typeof TOOL_NAMES.create | typeof TOOL_NAMES.edit;

/** Models follow a reminder in the result more reliably than one in the description. */
const RESULT_REMINDER: Record<BuildName, string> = {
  [TOOL_NAMES.create]:
    "If the dashboard was built, reply to the user in ONE short sentence: name the dashboard and offer one change. Don't list its sections, charts or numbers; they're on screen.",
  [TOOL_NAMES.edit]:
    "If the change was made, reply to the user in ONE short sentence saying what changed. Don't list the rest of the dashboard.",
};

/** A data tool's first sentence, for "Dashboards can show". */
function dataLine({ name, description = "" }: ToolDefinition): string {
  const sentence = (description.split(/(?<=\.)\s+(?=[A-Z])/)[0] ?? "")
    .replace(/\s*\([^()]*\)/g, "")
    .replace(/\.$/, "");
  if (sentence.length <= 160) return `- ${name}: ${sentence}`;
  const cut = sentence.slice(0, 160);
  return `- ${name}: ${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "")}…`;
}

const ID = stringProperty(
  "The dashboard's id (art_…), from the create_dashboard, edit_dashboard or get_dashboard result for it.",
);

/** Each tool's input: every property a required string. */
const INPUTS = {
  [TOOL_NAMES.create]: {
    title: stringProperty('A short name for the dashboard, such as "Orders, last 30 days".'),
    prompt: stringProperty(
      "What the user wants to see and who it's for, and which data to use. Don't list sections, charts or filters, and leave the queries and date ranges to the dashboard model, unless the user asked for them. The dashboard model sees only this prompt and the data, not the chat or other dashboards: include every name, id and preference from the conversation, and to reuse parts of another dashboard, describe them here. No numbers: the dashboard loads them. Leave out the title: it's passed separately.",
    ),
  },
  [TOOL_NAMES.edit]: {
    id: ID,
    prompt: stringProperty(
      "What to change, written to stand alone: the dashboard model sees only this and the dashboard, not the chat. Say which data a new part uses. No numbers.",
    ),
  },
  [TOOL_NAMES.get]: { id: ID },
} satisfies Record<ToolName, Record<string, StringProperty>>;

/** Each tool's description, with the data dashboards can show. */
function descriptions(data: ToolDefinition[]): Record<ToolName, string> {
  const dataList = data.length
    ? `\n\nDashboards can show this data, and nothing else:\n${data.map(dataLine).join("\n")}`
    : "";
  return {
    [TOOL_NAMES.create]: `Create a live dashboard for the user. Use it only when the user asks for a new dashboard; to change an existing one, use edit_dashboard. The dashboard model calls the data tools itself to explore the data, writes and checks the queries, and chooses the layout and filters. The dashboard loads its data live every time it opens. Returns once the dashboard is saved, or says why it couldn't be built: then say it didn't work and why, and never describe a dashboard that wasn't built. The user sees the dashboard, so reply in ONE short sentence that names it and offers one change, such as "Your sales by region dashboard is ready. Want a filter by quarter too?" Don't list its sections, charts or numbers.${dataList}`,
    [TOOL_NAMES.edit]:
      "Change what an existing dashboard shows, in place: add, remove or rework sections, charts, tables or filters. Its title stays as it is. 'It' or 'this' means the dashboard you created or changed last; use its id. Prefer this over create_dashboard unless the user asks for a new dashboard. Make one change per call, described against what's there. The dashboard model calls the data tools itself and writes the queries. Returns once the change is saved, or says why it couldn't be made: then say so and why, and never describe a change that didn't happen. If the dashboard is still being built or changed, tell the user and try again later. The user sees the dashboard update, so reply in ONE short sentence saying what changed.",
    [TOOL_NAMES.get]:
      "Read a dashboard the user can open: its name, its program in OpenUI Lang, with every section, chart, table and filter and the data tool or script each one reads, and whether the user can edit it. It has no numbers; the dashboard loads them when it opens. Read a dashboard before explaining or changing it. Answer from it in plain words; don't paste the program. If `isEditable` is false, the user can only view it, so don't call edit_dashboard: offer to create a new dashboard instead.",
  };
}

/** Throws for required keys `input` lacks, before any request. */
function checkInput(name: ToolName, input: Record<string, unknown>) {
  const keys = missing(input, Object.keys(INPUTS[name]));
  if (keys.length)
    throw new OpenUIApiError(`${keys.join(", ")} is required.`, "invalid_input", 400);
}

/** Runs one tool as `context`'s user. The reminder follows the reference line, which renderers ignore. */
async function runTool<Context extends ExecutionContext>(
  dashboard: Pick<Dashboard<Context>, "create" | "edit" | "get">,
  name: ToolName,
  input: Record<string, unknown>,
  context: Context,
  options: DashboardBuildOptions,
): Promise<string> {
  checkInput(name, input);
  if (name === TOOL_NAMES.get) {
    const params = input as unknown as GetDashboardParams;
    const {
      name: title,
      content,
      isEditable,
    } = await dashboard.get(params, context, {
      signal: options.signal,
    });
    return JSON.stringify({ name: title, content, isEditable });
  }
  const text =
    name === TOOL_NAMES.create
      ? await dashboard.create(input as unknown as CreateDashboardParams, context, options)
      : await dashboard.edit(input as unknown as EditDashboardParams, context, options);
  return `${text}\n\n${RESULT_REMINDER[name]}`;
}

/**
 * Streams one tool as `context`'s user: create and edit yield each message as it comes, the last with
 * the reminder; get yields its one result. The AI SDK reads the last yield; LangChain, the return value.
 */
async function* streamTool<Context extends ExecutionContext>(
  dashboard: Pick<Dashboard<Context>, "create" | "edit" | "get">,
  name: ToolName,
  input: Record<string, unknown>,
  context: Context,
  buildOptions: DashboardBuildOptions,
): AsyncGenerator<string, string | undefined> {
  if (name === TOOL_NAMES.get) {
    const result = await runTool(dashboard, name, input, context, buildOptions);
    yield result;
    return result;
  }
  checkInput(name, input);
  const options = { ...buildOptions, stream: true as const };
  const messages =
    name === TOOL_NAMES.create
      ? dashboard.create(input as unknown as CreateDashboardParams, context, options)
      : dashboard.edit(input as unknown as EditDashboardParams, context, options);
  let last: string | undefined;
  let held = false;
  for await (const message of messages) {
    // The first goes out at once, so the renderer shows the build; later ones wait for the next,
    // since only the last carries the reminder.
    if (held) yield last!;
    held = last !== undefined;
    if (!held) yield message;
    last = message;
  }
  if (last === undefined) return undefined;
  const final = `${last}\n\n${RESULT_REMINDER[name]}`;
  yield final;
  return final;
}

/** The tools for agent frameworks. */
export async function dashboardTools<Context extends ExecutionContext>(
  dashboard: Pick<Dashboard<Context>, "create" | "edit" | "get">,
  data: () => Promise<ToolDefinition[]>,
  context: Context,
  options: DashboardToolsOptions = {},
): Promise<DashboardTools | DashboardStreamTools> {
  const described = descriptions(await data());
  const spec = (name: ToolName) => ({
    name,
    description: described[name],
    inputSchema: dualSchema(INPUTS[name]),
  });
  const buildOptions = (callContext: unknown): DashboardBuildOptions => ({
    signal: callSignal(options.signal, callContext),
    waitUntil: options.waitUntil,
  });
  const tool = (name: ToolName): DashboardTool => ({
    ...spec(name),
    execute: (args, callContext) =>
      runTool(dashboard, name, args, context, buildOptions(callContext)),
  });
  const streamed = (name: ToolName): DashboardStreamTool => ({
    ...spec(name),
    execute: (args, callContext) =>
      streamTool(dashboard, name, args, context, buildOptions(callContext)),
  });
  return options.stream
    ? {
        create_dashboard: streamed(TOOL_NAMES.create),
        edit_dashboard: streamed(TOOL_NAMES.edit),
        get_dashboard: streamed(TOOL_NAMES.get),
      }
    : {
        create_dashboard: tool(TOOL_NAMES.create),
        edit_dashboard: tool(TOOL_NAMES.edit),
        get_dashboard: tool(TOOL_NAMES.get),
      };
}
