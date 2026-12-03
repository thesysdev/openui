import { describe, expect, it, vi } from "vitest";
import { defineDashboard } from ".";
import { caught, fakeFetch, json } from "../../__tests__/fake-fetch";
import { OpenUIApiError } from "../../core/errors";
import { createCloudApi } from "../../core/http";
import type { DataTool } from "../../interpreter/types";
import type { ArtifactLibrary } from "../types";

// The config block is lang-core's; these tests are about the tools around it.
vi.mock("./config", () => ({
  artifactConfig: () => (artifact: unknown) => JSON.stringify(artifact),
}));

type Context = { userId: string };
const context: Context = { userId: "user_1" };

const CLOUD_REPLY = "Sales is building.\n]]>openui:content?artifact_id=art_1&type=dashboard";
const STARTED = "Started Sales.\n]]>openui:content?artifact_id=art_1&type=dashboard";
const REMINDER = /^Reply to the user in ONE short sentence/;
const DASHBOARD = { name: "Sales", content: 'root = Stack([], "column")', isEditable: true };

const sales: DataTool<Context> = {
  description: "Sales rows",
  parameters: { type: "object", properties: {} },
  execute: async () => [],
};

/** OpenUI Cloud's streamed build: each message, then the end. */
function sse(...messages: string[]) {
  const chunk = (delta: unknown, finish: string | null = null) => ({
    artifact_id: "art_1",
    choices: [{ index: 0, delta, finish_reason: finish }],
  });
  const chunks = [...messages.map((content) => chunk({ content })), chunk({}, "stop")];
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

/** A dashboard on a fake OpenUI Cloud that starts every build and serves art_1, or answers `status`. */
function setup(status = 200) {
  const { fetch, requests } = fakeFetch(({ method, headers }) => {
    if (status !== 200) return json({ error: { message: "Refused" } }, status);
    if (headers["Accept"] === "text/event-stream") return sse(STARTED, CLOUD_REPLY);
    if (method === "GET") {
      const { name, content } = DASHBOARD;
      return json({ id: "art_1", kind: "dashboard", name, content, is_editable: true });
    }
    return json({
      artifact_id: "art_1",
      choices: [{ message: { role: "assistant", content: CLOUD_REPLY }, finish_reason: "stop" }],
    });
  });
  const api = createCloudApi({ apiKey: "k", baseUrl: "https://cloud.test", fetch });
  const dashboard = defineDashboard<Context>(api, {
    library: { components: {} } as unknown as ArtifactLibrary,
    model: "provider/model",
    tools: { sales },
  });
  return { dashboard, requests };
}

describe("dashboard.tools()", () => {
  it("returns the three tools, and create lists the data dashboards can show", async () => {
    const tools = await setup().dashboard.tools(context);
    expect(Object.keys(tools)).toEqual(["create_dashboard", "edit_dashboard", "get_dashboard"]);
    expect(Object.values(tools).map((tool) => tool.name)).toEqual(Object.keys(tools));
    expect(tools.create_dashboard.description).toContain(
      "Dashboards can show this data, and nothing else:\n- sales: Sales rows",
    );
  });

  it("gives a plain JSON Schema that is also a Standard Schema", async () => {
    const { inputSchema } = (await setup().dashboard.tools(context)).create_dashboard;
    const plain = {
      type: "object",
      properties: {
        title: { type: "string", description: expect.any(String) },
        prompt: { type: "string", description: expect.any(String) },
      },
      required: ["title", "prompt"],
      additionalProperties: false,
    };
    // JSON Schema SDKs and providers never see `~standard`.
    expect(JSON.parse(JSON.stringify(inputSchema))).toEqual(plain);

    const standard = inputSchema["~standard"];
    expect(standard.jsonSchema.input({ target: "draft-07" })).toEqual(plain);
    expect(standard.validate({ title: "T", prompt: "  " })).toEqual({
      issues: [{ message: "prompt is required.", path: ["prompt"] }],
    });
    expect(standard.validate({ title: "T", prompt: "P" })).toEqual({
      value: { title: "T", prompt: "P" },
    });
  });

  it("creates as the user, returning OpenUI Cloud's response and then the reply reminder", async () => {
    const { dashboard, requests } = setup();
    const tools = await dashboard.tools(context);
    const result = await tools.create_dashboard.execute({ title: "Sales", prompt: "By region" });
    const [response, reminder] = result.split("\n\n");
    expect(response).toBe(CLOUD_REPLY);
    expect(reminder).toMatch(REMINDER);
    expect(requests[0]!.body).toMatchObject({ user_id: "user_1" });
  });

  it("reads a dashboard as the user, as JSON with no reminder", async () => {
    const { dashboard, requests } = setup();
    const tools = await dashboard.tools(context);
    const result = await tools.get_dashboard.execute({ id: "art_1" });
    expect(JSON.parse(result)).toEqual(DASHBOARD);
    expect(requests[0]!.url.searchParams.get("user_id")).toBe("user_1");
  });

  it("with stream, yields the started message at once and the last with the reminder", async () => {
    const tools = await setup().dashboard.tools(context, { stream: true });
    const messages: string[] = [];
    const build = tools.create_dashboard.execute({ title: "Sales", prompt: "By region" });
    let step = await build.next();
    for (; !step.done; step = await build.next()) messages.push(step.value);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toBe(STARTED);
    const [response, reminder] = messages[1]!.split("\n\n");
    expect(response).toBe(CLOUD_REPLY);
    expect(reminder).toMatch(REMINDER);
    // LangChain takes the return value as the result.
    expect(step.value).toBe(messages[1]);
    // Get yields its one result, so all three tools share a type.
    const read = tools.get_dashboard.execute({ id: "art_1" });
    const result = await read.next();
    expect(await read.next()).toEqual({ done: true, value: result.value });
  });

  it("cancels a call with the options' signal, as well as the framework's", async () => {
    const { dashboard, requests } = setup();
    const options = new AbortController();
    const call = new AbortController();
    const tools = await dashboard.tools(context, { signal: options.signal });
    await tools.get_dashboard.execute({ id: "art_1" }, { abortSignal: call.signal });
    await tools.get_dashboard.execute(
      { id: "art_1" },
      { abortSignal: new AbortController().signal },
    );
    const aborted = () => requests.map((request) => request.signal?.aborted);
    call.abort();
    expect(aborted()).toEqual([true, false]);
    options.abort();
    expect(aborted()).toEqual([true, true]);
  });

  it("rejects missing input before calling OpenUI Cloud", async () => {
    const { dashboard, requests } = setup();
    const tools = await dashboard.tools(context);
    expect(await caught(() => tools.create_dashboard.execute({ title: "T" }))).toMatchObject({
      message: "prompt is required.",
    });
    expect(requests).toEqual([]);
  });

  it("throws OpenUI Cloud's error as is", async () => {
    const tools = await setup(429).dashboard.tools(context);
    const error = await caught(() => tools.edit_dashboard.execute({ id: "art_9", prompt: "P" }));
    expect(error).toBeInstanceOf(OpenUIApiError);
    expect(error).toMatchObject({ message: "Refused", status: 429 });
  });
});
