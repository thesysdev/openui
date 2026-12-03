import type { RequestOptions } from "../../core/resource";
import type { ExecutionContext, Interpreter, InterpreterOptions } from "../../interpreter/types";
import type { ArtifactLibrary, ArtifactPromptOptions, CloudArtifact } from "../types";

export type DashboardOptions<Context extends ExecutionContext = ExecutionContext> = {
  library: ArtifactLibrary;
  /** The model that builds and edits dashboards, as `provider/model`. */
  model: string;
  /** How much the model thinks, for models that can: as OpenAI's `reasoning_effort`. */
  reasoningEffort?: "minimal" | "low" | "medium" | "high";
  /**
   * Tool-call rounds before the model must write the dashboard. Default: 20. With `0` the
   * model calls no tools directly, but its data scripts still call them.
   */
  maxToolRounds?: number;
  promptOptions?: ArtifactPromptOptions;
  /**
   * Your business context: what it does, who reads the dashboards, your terms,
   * calendar and units. The same for every user; sent with every create and edit.
   */
  instructions?: string;
} & InterpreterOptions<Context>;

export interface CreateDashboardParams {
  /** A short title, such as "Q3 sales by region". */
  title: string;
  /** What to build. The subagent sees only this, so include any data it needs. */
  prompt: string;
}

export interface EditDashboardParams {
  id: string;
  /** The change to make, and any data it needs. */
  prompt: string;
}

export interface GetDashboardParams {
  id: string;
}

/** JSON Schema that is also a Standard Schema (`~standard` is non-enumerable), so SDKs taking either accept it. */
export type DashboardToolSchema = {
  type: "object";
  properties: Record<string, { type: "string"; description: string }>;
  required: string[];
  additionalProperties: false;
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) =>
      | { readonly value: Record<string, unknown>; readonly issues?: undefined }
      | {
          readonly issues: ReadonlyArray<{
            readonly message: string;
            readonly path?: ReadonlyArray<PropertyKey>;
          }>;
        };
    readonly types?: {
      readonly input: Record<string, unknown>;
      readonly output: Record<string, unknown>;
    };
    readonly jsonSchema: {
      readonly input: (options: { readonly target: string }) => Record<string, unknown>;
      readonly output: (options: { readonly target: string }) => Record<string, unknown>;
    };
  };
};

/** A dashboard tool for agent frameworks; also an AI SDK tool as is. */
export interface DashboardTool {
  name: string;
  description: string;
  inputSchema: DashboardToolSchema;
  /**
   * Resolves with OpenUI Cloud's last message for create and edit, once the dashboard is saved or
   * failed (render it as is), or the dashboard as JSON for get. Throws a sentence for the model.
   * `callContext` is the framework's.
   */
  execute(input: Record<string, unknown>, callContext?: unknown): Promise<string>;
}

/** A type, not an interface, so it fits `Record<string, Tool>` parameters such as the AI SDK's `tools`. */
export type DashboardTools = Record<
  "create_dashboard" | "edit_dashboard" | "get_dashboard",
  DashboardTool
>;

/**
 * A tool with `{ stream: true }`: `execute` yields each message (get has one) and returns the last,
 * which is for the model. The AI SDK reads the last yield; LangChain, the return value.
 */
export interface DashboardStreamTool extends Omit<DashboardTool, "execute"> {
  execute(
    input: Record<string, unknown>,
    callContext?: unknown,
  ): AsyncGenerator<string, string | undefined>;
}

/** The tools with `{ stream: true }`. A type, not an interface, so it fits `Record<string, Tool>`. */
export type DashboardStreamTools = {
  create_dashboard: DashboardStreamTool;
  edit_dashboard: DashboardStreamTool;
  get_dashboard: DashboardStreamTool;
};

export interface DashboardToolsOptions {
  /**
   * Makes each `execute` an async generator function: it yields each message and returns the last.
   * Use it with frameworks that support tool streaming, such as the AI SDK and LangChain.
   */
  stream?: boolean;
  /** Cancels the tools' calls, as well as the framework's own signal. */
  signal?: AbortSignal;
}

/**
 * Creates and edits live dashboards. A call runs the tool rounds (typically 20-45 s) and the
 * generation, then resolves once the dashboard is saved or failed, with a message saying which:
 * return it from your tool as is and pass it to the renderer. `{ stream: true }` also yields a
 * message once the dashboard has an id, so the renderer shows the build: return the last one.
 */
export interface Dashboard<Context extends ExecutionContext = ExecutionContext> {
  /** The dashboard is `context.userId`'s: until shared, only they can open, edit and run it. */
  create(
    params: CreateDashboardParams,
    context: Context,
    options: RequestOptions & { stream: true },
  ): AsyncIterable<string>;
  create(
    params: CreateDashboardParams,
    context: Context,
    options?: RequestOptions & { stream?: false },
  ): Promise<string>;
  /**
   * Edits in place, for its owner or anyone it's shared with for editing.
   * Renderers keep the current version until the edit is ready.
   */
  edit(
    params: EditDashboardParams,
    context: Context,
    options: RequestOptions & { stream: true },
  ): AsyncIterable<string>;
  edit(
    params: EditDashboardParams,
    context: Context,
    options?: RequestOptions & { stream?: false },
  ): Promise<string>;
  /**
   * Reads a dashboard the user can open, own or shared. Give the model its `name` and
   * `content`, or the renderer its `id`.
   */
  get(
    params: GetDashboardParams,
    context: Context,
    options?: RequestOptions,
  ): Promise<CloudArtifact>;
  /** Runs this dashboard's data tools and generated scripts on your server. */
  readonly interpreter: Interpreter<Context>;
  /**
   * The tools for agent frameworks, as `context`'s user. With `stream: true`, create and edit
   * yield each message as it comes: the first once the dashboard has an id, the last once it's
   * saved or failed.
   */
  tools(
    context: Context,
    options?: DashboardToolsOptions & { stream?: false },
  ): Promise<DashboardTools>;
  tools(
    context: Context,
    options: DashboardToolsOptions & { stream: true },
  ): Promise<DashboardStreamTools>;
}
