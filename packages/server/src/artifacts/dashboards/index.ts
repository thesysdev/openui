import { createArtifacts } from "..";
import { actAsFields } from "../../core/act-as";
import { invalidInput, invalidResponse, OpenUIApiError } from "../../core/errors";
import { isRecord } from "../../core/guards";
import type { CloudApi } from "../../core/http";
import { requireId, requireText } from "../../core/resource";
import { createInterpreter, dataToolLoader, toToolDefinitions } from "../../interpreter/execute";
import { mcpServers } from "../../interpreter/mcp";
import { assertUser, ToolExecutionError, type ExecutionContext } from "../../interpreter/types";
import { artifactConfig } from "./config";
import { dashboardTools } from "./dashboard-tools";
import { readDetached } from "./detached";
import { runToolRound, type ModelToolCall, type ToolMessage } from "./tool-round";
import type { Dashboard, DashboardBuildOptions, DashboardOptions } from "./types";

/** OpenUI Cloud's route that builds and edits dashboards, round by round. */
const DASHBOARD_ROUTE = "/v1/dashboard/chat/completions";

function invalidLibrary(error: unknown): never {
  throw new OpenUIApiError(
    error instanceof Error ? error.message : String(error),
    "invalid_library",
  );
}

/** A build's first request sends the config block and prompt; each later round, tool results. */
type ChatMessage = { role: "system" | "user"; content: string } | ToolMessage;

/** The dashboard behind `openui.defineDashboard`. */
export function defineDashboard<Context extends ExecutionContext>(
  api: CloudApi,
  options: DashboardOptions<Context>,
): Dashboard<Context> {
  // Type-checked callers can't get these wrong; plain JavaScript callers can.
  const {
    library,
    model,
    reasoningEffort,
    maxToolRounds,
    toolChoice,
    promptOptions,
    instructions,
    tools,
    mcp,
  } = options;
  if (typeof model !== "string" || !model.trim()) {
    invalidInput("model is required, as `provider/model`, such as anthropic/claude-sonnet-4.6");
  }
  if (!isRecord(library) || !isRecord(library["components"])) {
    invalidInput("library is required as a library spec, such as `library.toSpec()`");
  }
  if (instructions !== undefined && typeof instructions !== "string") {
    invalidInput("instructions must be a string");
  }
  if (toolChoice !== undefined && toolChoice !== "auto" && toolChoice !== "none") {
    invalidInput('toolChoice must be "auto" or "none"');
  }
  if (!isRecord(tools) && mcpServers(mcp).length === 0) {
    invalidInput("Dashboards need data tools: pass `tools`, `mcp`, or both");
  }

  const artifacts = createArtifacts(api);
  // One list of tools for generation and the interpreter; MCP tools are listed once.
  const loadTools = dataToolLoader<Context>({ tools, mcp } as DashboardOptions<Context>);
  const interpreter = createInterpreter<Context>(api, loadTools);

  /** What generation sees of your data tools and the MCP server's. */
  async function toolDefinitions() {
    try {
      return toToolDefinitions(await loadTools());
    } catch (error) {
      if (error instanceof ToolExecutionError) {
        throw new OpenUIApiError(error.message, error.code, error.status);
      }
      throw error;
    }
  }

  let config: ReturnType<typeof artifactConfig>;
  try {
    config = artifactConfig(library, promptOptions, instructions);
  } catch (error) {
    invalidLibrary(error);
  }

  /** The first request of a build: the config block and the user's prompt. */
  async function initialMessages(
    context: Context,
    prompt: string,
    call: { title?: string; id?: string },
  ): Promise<ChatMessage[]> {
    // The dashboard belongs to `context.userId`, in the client's app if it has one.
    assertUser(context);
    // The model may call these tools and openui_create_script, whose scripts runToolRound runs.
    const definitions = await toolDefinitions();
    return [
      {
        role: "system",
        content: config({
          tools: definitions,
          ...call,
          ...(maxToolRounds !== undefined && { maxToolRounds }),
        }),
      },
      { role: "user", content: prompt },
    ];
  }

  const request = (
    context: Context,
    messages: ChatMessage[],
    artifactId: string | undefined,
    edit: boolean,
  ) => ({
    model,
    messages,
    ...(artifactId !== undefined && { artifact_id: artifactId }),
    ...(reasoningEffort !== undefined && { reasoning_effort: reasoningEffort }),
    // A build's first request only: later ones carry tool results.
    ...(toolChoice !== undefined && artifactId === undefined && { tool_choice: toolChoice }),
    // An edit may come through a group share; a new dashboard is the user's alone.
    ...actAsFields(api, { userId: context.userId, groupIds: edit ? context.groupIds : undefined }),
  });

  /** How a round ended: the dashboard saved or failed, or the model's tool calls to run. */
  type Round = { done: true } | { calls: ModelToolCall[]; artifactId: string };
  /** The dashboard's id and the build's version, as far as the build has them. */
  type Ids = { artifactId?: string; version?: string };

  const notStarted = () =>
    new OpenUIApiError("OpenUI Cloud didn't start a background artifact", "invalid_response", 502);

  /**
   * One round, streamed: yields each whole message OpenUI Cloud sends. The id and version
   * may come in any round, and go into `ids` as they do.
   */
  async function* readStream(
    body: unknown,
    ids: Ids,
    signal: AbortSignal,
  ): AsyncGenerator<string, Round> {
    const calls: Array<{ id: string; function: { name: string; arguments: string } }> = [];
    let finish: unknown;
    let said = false;
    for await (const chunk of api.stream(DASHBOARD_ROUTE, body, signal)) {
      if (typeof chunk["artifact_id"] === "string") ids.artifactId = chunk["artifact_id"];
      if (typeof chunk["artifact_version"] === "string") ids.version = chunk["artifact_version"];
      const choice: unknown = Array.isArray(chunk["choices"]) ? chunk["choices"][0] : undefined;
      if (!isRecord(choice)) continue;
      const delta = isRecord(choice["delta"]) ? choice["delta"] : {};
      if (typeof delta["content"] === "string" && delta["content"]) {
        said = true;
        yield delta["content"];
      }
      if (Array.isArray(delta["tool_calls"])) {
        for (const part of delta["tool_calls"]) {
          const index = Number(part.index ?? calls.length);
          const call = (calls[index] ??= { id: "", function: { name: "", arguments: "" } });
          call.id ||= part.id ?? "";
          call.function.name += part.function?.name ?? "";
          call.function.arguments += part.function?.arguments ?? "";
        }
      }
      if (choice["finish_reason"]) finish = choice["finish_reason"];
    }
    // The last round always says how the build ended; without that message there's nothing to return.
    if (finish === "stop") {
      if (!said) throw invalidResponse();
      return { done: true };
    }
    if (finish === undefined) {
      throw new OpenUIApiError(
        "OpenUI Cloud's stream ended before the build did",
        "invalid_response",
        502,
      );
    }
    const { artifactId } = ids;
    if (finish !== "tool_calls" || !calls.length || artifactId === undefined) throw notStarted();
    return { calls, artifactId };
  }

  /** Runs the tool rounds and the generation; yields each message OpenUI Cloud sends. */
  async function* build(
    context: Context,
    prompt: string,
    call: { title?: string; id?: string },
    ids: Ids,
    signal: AbortSignal,
  ): AsyncGenerator<string> {
    let messages = await initialMessages(context, prompt, call);
    // OpenUI Cloud ends the rounds: the model writes once it's done, or at maxToolRounds.
    for (;;) {
      const body = request(context, messages, ids.artifactId, call.id !== undefined);
      const round = yield* readStream(body, ids, signal);
      if ("done" in round) return;
      const { calls, artifactId } = round;
      // OpenUI Cloud keeps the build's turns: send only the new results.
      const tools = await loadTools();
      messages = await runToolRound({
        calls,
        tools,
        context,
        signal,
        interpreter,
        artifactId,
        version: ids.version,
      });
    }
  }

  /**
   * Runs a build streamed, or plain: then it waits until the dashboard is saved or failed and
   * resolves with the last message. The build outlives its caller (`readDetached`). `args` is
   * read inside, so bad ones fail like any error.
   */
  function run(
    options: (DashboardBuildOptions & { stream?: boolean }) | undefined,
    context: Context,
    args: () => { prompt: string; call: { title?: string; id?: string } },
  ) {
    const messages = (async function* () {
      const { prompt, call } = args();
      const ids: Ids = {};
      yield* readDetached(
        (signal) => build(context, prompt, call, ids, signal),
        () => (call.id ?? ids.artifactId) !== undefined,
        options,
      );
    })();
    if (options?.stream) return messages;
    return (async () => {
      let last = "";
      for await (const message of messages) last = message;
      return last;
    })();
  }

  const core: Pick<Dashboard<Context>, "create" | "edit" | "get"> = {
    create(params, context, options = {}) {
      return run(options, context, () => ({
        prompt: requireText(params.prompt, "prompt"),
        call: { title: requireText(params.title, "title") },
      })) as never;
    },

    // OpenUI Cloud edits the version it stores.
    edit(params, context, options = {}) {
      return run(options, context, () => ({
        prompt: requireText(params.prompt, "prompt"),
        call: { id: requireId(params.id, "id") },
      })) as never;
    },

    // Always as the user, never the org: the model picks the id.
    async get({ id }, context, { signal } = {}) {
      assertUser(context);
      const { userId, groupIds } = context;
      return artifacts.get(id, { userId, groupIds, signal });
    },
  };

  // The same calls, as tools for agent frameworks.
  return {
    ...core,
    interpreter,
    tools(context, options) {
      return dashboardTools(core, toolDefinitions, context, options) as never;
    },
  };
}
