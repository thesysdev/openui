import { afterEach, describe, expect, it, vi } from "vitest";
import { defineDashboard } from ".";
import type { CloudApi } from "../../core/http";
import type { DataTool } from "../../interpreter/types";
import type { ArtifactLibrary } from "../types";
import type { Dashboard } from "./types";

// The config block is lang-core's; these tests are about the requests around it.
vi.mock("./config", () => ({
  artifactConfig: () => (artifact: unknown) => JSON.stringify(artifact),
}));

const context = { userId: "user_1", team: "blue" };
type Context = typeof context;
type Message = Record<string, unknown>;

type Chunk = Record<string, unknown>;
const chunk = (delta: unknown, finish: string | null = null): Chunk => ({
  artifact_id: "art_1",
  choices: [{ index: 0, delta, finish_reason: finish }],
});
/** A round that ends the build: how it ended, then the finish. */
const ended = [chunk({ role: "assistant", content: "Dashboard created" }), chunk({}, "stop")];
const toolCall = (id: string, name: string, args = "{}") => ({
  id,
  type: "function",
  function: { name, arguments: args },
});
const toolCalls = (...calls: unknown[]) => [
  chunk({ tool_calls: calls.map((call, index) => ({ index, ...(call as object) })) }),
  chunk({}, "tool_calls"),
];
const rounds = (count: number) =>
  Array.from({ length: count }, (_, i) => toolCalls(toolCall(`c${i}`, "sales")));

/** A dashboard on a mocked API that streams the next round's chunks for each build request. */
function setup(
  replies: Chunk[][],
  tools: Record<string, DataTool<Context>>,
  options: { toolChoice?: "auto" | "none" } = {},
) {
  const bodies: Array<{ messages: Message[]; artifact_id?: string; tool_choice?: string }> = [];
  const executes: Array<Record<string, unknown>> = [];
  const send = async (_method: string, path: string, { body }: { body?: unknown } = {}) => {
    if (path === "/v1/frontend-tokens") return { token: "fct_1", expires_at: 1 };
    if (path === "/v1/app/execute") {
      executes.push(body as Record<string, unknown>);
      return { status: "done", result: { revenue: 7 } };
    }
    return {};
  };
  async function* stream(_path: string, body: unknown) {
    // Copied, because the messages array grows between requests.
    bodies.push(JSON.parse(JSON.stringify(body)));
    yield* replies[bodies.length - 1]!;
  }
  const dashboard = defineDashboard<Context>({ send, stream } as unknown as CloudApi, {
    library: { components: {} } as unknown as ArtifactLibrary,
    model: "provider/model",
    tools,
    ...options,
  });
  return { dashboard, bodies, executes };
}

const create = (dashboard: Dashboard<Context>, signal?: AbortSignal) =>
  dashboard.create({ title: "T", prompt: "P" }, context, { signal });

const sales: DataTool<Context> = {
  description: "Sales rows",
  parameters: { type: "object", properties: { region: { type: "string" } } },
  execute: vi.fn(async () => [{ region: "EU", total: 10 }]),
};
const tool = (execute: () => unknown) => ({ parameters: {}, execute }) as DataTool<Context>;

const error = (message: Message | undefined) =>
  (JSON.parse(message?.["content"] as string) as { error?: { code: string } }).error?.code;

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("defineDashboard create", () => {
  it("sends the data tools in the config block, not as top-level tools", async () => {
    const bare = { execute: async () => 1 } as unknown as DataTool<Context>;
    const { dashboard, bodies } = setup([ended], { sales, bare });
    await create(dashboard);
    expect(bodies[0]).not.toHaveProperty("tools");
    const config = JSON.parse(bodies[0]!.messages[0]!["content"] as string) as {
      tools: Array<{ name: string }>;
    };
    expect(config.tools.map((t) => t.name)).toEqual(["sales", "bare"]);
  });

  it("sends no tool_choice unless asked", async () => {
    const { dashboard, bodies } = setup([ended], { sales });
    await create(dashboard);
    expect(bodies[0]).not.toHaveProperty("tool_choice");
  });

  it('with toolChoice "none", builds in one request that still lists the data tools', async () => {
    const { dashboard, bodies } = setup([ended], { sales }, { toolChoice: "none" });
    await expect(create(dashboard)).resolves.toBe("Dashboard created");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.tool_choice).toBe("none");
    const config = JSON.parse(bodies[0]!.messages[0]!["content"] as string) as {
      tools: Array<{ name: string }>;
    };
    expect(config.tools.map((t) => t.name)).toEqual(["sales"]);
  });

  it("rejects a toolChoice other than auto or none", () => {
    expect(() => setup([], { sales }, { toolChoice: "required" as "none" })).toThrow(
      'toolChoice must be "auto" or "none"',
    );
  });

  it("sends tool_choice on a build's first request only", async () => {
    // A server that doesn't know tool_choice answers with tool calls anyway.
    const { dashboard, bodies } = setup([rounds(1)[0]!, ended], { sales }, { toolChoice: "none" });
    await create(dashboard);
    expect(bodies[0]!.tool_choice).toBe("none");
    expect(bodies[1]).not.toHaveProperty("tool_choice");
  });

  it("runs a saved script of the build by the dashboard's id and version, and sends the id back", async () => {
    const script = '{"name":"revenue","code":"async () => 1","args":{"d":7}}';
    const reply = toolCalls(toolCall("c1", "openui_create_script", script)).map((part) => ({
      ...part,
      artifact_id: "art_build",
      artifact_version: "v_build",
    }));
    const { dashboard, bodies, executes } = setup([reply, ended], { sales });
    await expect(create(dashboard)).resolves.toBe("Dashboard created");
    expect(executes).toEqual([
      {
        artifact_id: "art_build",
        artifact_version: "v_build",
        user_id: "user_1",
        name: "revenue",
        arguments: { d: 7 },
        tool_results: [],
      },
    ]);
    expect(bodies[0]).not.toHaveProperty("artifact_id");
    expect(bodies[1]!.artifact_id).toBe("art_build");
    // OpenUI Cloud holds the build's turns: only the new results go back.
    expect(bodies[1]!.messages).toEqual([
      { role: "tool", tool_call_id: "c1", content: '{"revenue":7}' },
    ]);
    expect(sales.execute).not.toHaveBeenCalled();
  });

  // A build as OpenUI Cloud streams it: started, a round of tool calls, a keepalive, how it ended.
  const build = () => [
    [
      chunk({ role: "assistant", content: "Started ref" }),
      ...toolCalls(toolCall("c1", "sales", '{"region":"EU"}')),
    ],
    [{ artifact_id: "art_1", choices: [] }, chunk({ content: "Created ref" }), chunk({}, "stop")],
  ];

  it("streams: the started message at once, the round's calls run, then how it ended", async () => {
    const { dashboard, bodies } = setup(build(), { sales });
    const messages: string[] = [];
    for await (const message of dashboard.create({ title: "T", prompt: "P" }, context, {
      stream: true,
    })) {
      messages.push(message);
    }
    expect(messages).toEqual(["Started ref", "Created ref"]);
    expect(bodies[1]).toMatchObject({
      artifact_id: "art_1",
      messages: [{ role: "tool", tool_call_id: "c1" }],
    });
    expect(sales.execute).toHaveBeenCalledWith({ region: "EU" }, context, expect.anything());
  });

  it("without stream, waits for the build to end and resolves with how it ended", async () => {
    const { dashboard, bodies } = setup(build(), { sales });
    await expect(create(dashboard)).resolves.toBe("Created ref");
    expect(bodies).toHaveLength(2);
  });

  it("runs the model's tool calls and sends the results back in order", async () => {
    const reply = toolCalls(
      toolCall("c1", "sales", '{"region":"EU"}'),
      toolCall("c2", "sales", "{}"),
    );
    const { dashboard, bodies } = setup([reply, ended], { sales });
    await expect(create(dashboard)).resolves.toBe("Dashboard created");

    const options = { signal: expect.any(AbortSignal) };
    expect(sales.execute).toHaveBeenNthCalledWith(1, { region: "EU" }, context, options);
    expect(sales.execute).toHaveBeenNthCalledWith(2, {}, context, options);
    // OpenUI Cloud keeps the build's turns: only the new results go back.
    expect(bodies[1]!.messages).toEqual([
      { role: "tool", tool_call_id: "c1", content: '[{"region":"EU","total":10}]' },
      { role: "tool", tool_call_id: "c2", content: '[{"region":"EU","total":10}]' },
    ]);
  });

  it("answers failing, unknown and badly called tools with an error and still resolves", async () => {
    const broken = tool(async () => {
      throw new Error("x".repeat(20_000));
    });
    const reply = toolCalls(
      toolCall("c1", "broken"),
      toolCall("c2", "missing"),
      toolCall("c3", "sales", "[1]"),
    );
    const { dashboard, bodies } = setup([reply, ended], { sales, broken });
    await expect(create(dashboard)).resolves.toBe("Dashboard created");

    const results = bodies[1]!.messages;
    expect(JSON.parse(results[0]!["content"] as string)).toEqual({
      error: { code: "tool_exec_error", message: "x".repeat(20_000) },
    });
    expect(results.slice(1).map(error)).toEqual(["tool_not_found", "bad_args"]);
    expect(sales.execute).not.toHaveBeenCalled();
  });

  it("sends a large result back as it is, and an unserializable one as an error", async () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ id: i, note: "x".repeat(400) }));
    const reply = toolCalls(toolCall("c1", "big"), toolCall("c2", "bigint"));
    const tools = { big: tool(async () => rows), bigint: tool(async () => ({ id: 1n })) };
    const { dashboard, bodies } = setup([reply, ended], tools);
    await expect(create(dashboard)).resolves.toBe("Dashboard created");
    expect(bodies[1]!.messages[0]!["content"]).toBe(JSON.stringify(rows));
    expect(error(bodies[1]!.messages[1])).toBe("tool_exec_error");
  });

  it("keeps going for as many rounds as the model asks", async () => {
    const { dashboard, bodies } = setup([...rounds(12), ended], { sales });
    await expect(create(dashboard)).resolves.toBe("Dashboard created");
    expect(bodies).toHaveLength(13);
    expect(sales.execute).toHaveBeenCalledTimes(12);
  });

  it("answers tools still running after 60 seconds with a timeout and continues", async () => {
    vi.useFakeTimers();
    const slow = tool(() => new Promise(() => {}));
    const reply = toolCalls(toolCall("c1", "slow"), toolCall("c2", "sales"));
    const { dashboard, bodies } = setup([reply, ended], { slow, sales });
    const created = create(dashboard);
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(created).resolves.toBe("Dashboard created");
    expect(bodies[1]!.messages.map(error)).toEqual(["tool_timeout", undefined]);
  });

  it("rejects when the caller aborts while a tool runs", async () => {
    const controller = new AbortController();
    const slow = tool(() => {
      controller.abort(new Error("cancelled"));
      return new Promise(() => {});
    });
    const { dashboard, bodies } = setup([toolCalls(toolCall("c1", "slow")), ended], { slow });
    await expect(create(dashboard, controller.signal)).rejects.toThrow("cancelled");
    expect(bodies).toHaveLength(1);
  });

  it("fails on any other reply, an empty one, and when the stream ends before the build does", async () => {
    const failure = { code: "invalid_response", status: 502 };
    const text = [chunk({ role: "assistant", content: "hi" }), chunk({}, "length")];
    await expect(create(setup([text], { sales }).dashboard)).rejects.toMatchObject(failure);
    // A last round with no message, plain or streamed.
    const empty = () => setup([[chunk({}, "stop")]], { sales }).dashboard;
    await expect(create(empty())).rejects.toMatchObject(failure);
    const drain = async () => {
      for await (const _ of empty().create({ title: "T", prompt: "P" }, context, { stream: true }));
    };
    await expect(drain()).rejects.toMatchObject(failure);
    const cut = [chunk({ role: "assistant", content: "Started ref" })];
    await expect(create(setup([cut], { sales }).dashboard)).rejects.toMatchObject(failure);
    expect(sales.execute).not.toHaveBeenCalled();
  });
});
