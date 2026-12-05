import { OpenUIApiError } from "../../core/errors";
import type { ExecutionContext, ToolDefinition } from "../../interpreter/types";
import type {
  CreateDashboardParams,
  Dashboard,
  DashboardStreamTool,
  DashboardStreamTools,
  DashboardTool,
  DashboardToolSchema,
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
    "Reply to the user in ONE short sentence: name the dashboard and offer one change. Don't list its sections, charts or numbers; they're on screen.",
  [TOOL_NAMES.edit]:
    "Reply to the user in ONE short sentence saying what changed. Don't list the rest of the dashboard.",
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

const string = (description: string) => ({ type: "string" as const, description });

const ID = string(
  "The dashboard's id (art_…), from the create_dashboard, edit_dashboard or get_dashboard result for it.",
);

/** Each tool's input: every property a required string. */
const INPUTS = {
  [TOOL_NAMES.create]: {
    title: string('A short title the user will recognise, such as "Orders, last 30 days".'),
    prompt: string(
      "The complete brief. The builder sees only this, not the chat: the question the dashboard answers, its sections, metrics, charts, tables and filters, the time range, and which data each part uses. Include every name, id and preference from the conversation. Ask only for what the user wants; don't add sections they didn't ask for. If the request is vague, pick a sensible set and say so. No numbers.",
    ),
  },
  [TOOL_NAMES.edit]: {
    id: ID,
    prompt: string(
      "The change, written to stand alone since the builder sees only this, not the chat: what to add, remove or change, and which data it uses. No numbers.",
    ),
  },
  [TOOL_NAMES.get]: { id: ID },
} satisfies Record<ToolName, Record<string, { type: "string"; description: string }>>;

/** The required keys `input` lacks. */
function missing(input: Record<string, unknown>, keys: string[]): string[] {
  return keys.filter((key) => typeof input[key] !== "string" || !(input[key] as string).trim());
}

/** Each tool's description, with the data dashboards can show. */
function descriptions(data: ToolDefinition[]): Record<ToolName, string> {
  const dataList = data.length
    ? `\n\nDashboards can show this data, and nothing else:\n${data.map(dataLine).join("\n")}`
    : "";
  return {
    [TOOL_NAMES.create]: `Create a new live dashboard for the user. Use it only when the user asks for a new dashboard; to change an existing one, call edit_dashboard. The dashboard loads its data live every time it opens, so describe what to show and never include numbers or any data. The prompt is the dashboard model's whole brief, so it has to stand on its own. Returns once the dashboard is built; the user sees it, so then reply in ONE short sentence that names the dashboard and offers one change, such as "Your sales by region dashboard is ready. Want a filter by quarter too?" Don't list its sections, charts or numbers, and don't repeat the result.${dataList}`,
    [TOOL_NAMES.edit]:
      "Change an existing dashboard in place: add, remove or rework sections, charts, tables or filters. 'It' or 'this' means the dashboard you created or changed last; use its id. Prefer this over create_dashboard unless the user asks for a new dashboard. Make one change per call. Each edit should be one change, described against what's there. Returns once the change is made; the user sees the dashboard update, so then reply in ONE short sentence saying what changed.",
    [TOOL_NAMES.get]:
      "Read a dashboard the user can open: its name, its layout as an OpenUI program (sections, charts, tables, and the data each uses) and whether the user can edit it. It has no numbers; the dashboard loads them when it opens. Use it to answer questions about a dashboard, or before changing one from an earlier conversation. Answer from it in plain words; don't paste the program. If `isEditable` is false, the user can only view it, so don't call edit_dashboard: offer to create a new dashboard instead.",
  };
}

/** Every property is a required string. */
function jsonSchema(properties: Record<string, { type: "string"; description: string }>) {
  return {
    type: "object" as const,
    properties,
    required: Object.keys(properties),
    additionalProperties: false as const,
  };
}

/** The JSON Schema plus a hidden `~standard`: Standard Schema SDKs find it, `JSON.stringify` skips it. */
function dualSchema(
  properties: Record<string, { type: "string"; description: string }>,
): DashboardToolSchema {
  const schema = jsonSchema(properties);
  Object.defineProperty(schema, "~standard", {
    enumerable: false,
    value: {
      version: 1,
      vendor: "openui",
      validate(value: unknown) {
        const input = (value ?? {}) as Record<string, unknown>;
        const keys = missing(input, schema.required);
        return keys.length
          ? { issues: keys.map((key) => ({ message: `${key} is required.`, path: [key] })) }
          : { value: input };
      },
      jsonSchema: {
        input: () => jsonSchema(properties),
        output: () => jsonSchema(properties),
      },
    },
  });
  return schema as DashboardToolSchema;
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
  signal?: AbortSignal,
): Promise<string> {
  checkInput(name, input);
  if (name === TOOL_NAMES.get) {
    const params = input as unknown as GetDashboardParams;
    const { name: title, content, isEditable } = await dashboard.get(params, context, { signal });
    return JSON.stringify({ name: title, content, isEditable });
  }
  const text =
    name === TOOL_NAMES.create
      ? await dashboard.create(input as unknown as CreateDashboardParams, context, { signal })
      : await dashboard.edit(input as unknown as EditDashboardParams, context, { signal });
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
  signal?: AbortSignal,
): AsyncGenerator<string, string | undefined> {
  if (name === TOOL_NAMES.get) {
    const result = await runTool(dashboard, name, input, context, signal);
    yield result;
    return result;
  }
  checkInput(name, input);
  const options = { stream: true as const, signal };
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

/** The framework's abort signal, whatever it calls it. */
function signalOf(callContext: unknown): AbortSignal | undefined {
  if (typeof callContext !== "object" || callContext === null) return undefined;
  const { abortSignal, signal } = callContext as { abortSignal?: unknown; signal?: unknown };
  const found = abortSignal ?? signal;
  return found instanceof AbortSignal ? found : undefined;
}

/** Aborts when either signal does. */
function either(a?: AbortSignal, b?: AbortSignal): AbortSignal | undefined {
  if (!a || !b) return a ?? b;
  const controller = new AbortController();
  for (const signal of [a, b]) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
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
  const signal = (callContext: unknown) => either(options.signal, signalOf(callContext));
  const tool = (name: ToolName): DashboardTool => ({
    ...spec(name),
    execute: (args, callContext) => runTool(dashboard, name, args, context, signal(callContext)),
  });
  const streamed = (name: ToolName): DashboardStreamTool => ({
    ...spec(name),
    execute: (args, callContext) => streamTool(dashboard, name, args, context, signal(callContext)),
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
