import { EventSchemas, EventType, type AGUIEvent } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { streamOpenUI } from "../stream-relay";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("streamOpenUI", () => {
  it("streams from /threads/{threadId}/runs/stream with official options across chunked CRLF SSE", async () => {
    const sse = [
      ": heartbeat\r\n\r\n",
      sseFrame("metadata", { run_id: "run-1", thread_id: "ignored-server-thread" }, "\r\n"),
      "event: messages\r\ndata: not-json\r\n\r\n",
      "event: messages\r\ndata:" +
        JSON.stringify([{ type: "human", id: "h1", content: "ignored" }, { langgraph_step: 0 }]) +
        "\r\n\r\n",
      "event: messages\r\nid: 2\r\ndata:" +
        JSON.stringify([
          { type: "AIMessageChunk", id: "m1", content: "Hel" },
          { langgraph_node: "agent", langgraph_step: 1 },
        ]) +
        "\r\n\r\n",
      sseFrame(
        "messages",
        [
          { type: "AIMessageChunk", id: "m1", content: [{ type: "text", text: "lo" }] },
          { langgraph_node: "agent", langgraph_step: 1 },
        ],
        "\r\n",
      ),
    ].join("");

    // Split intentionally right inside `\r\n\r\n` boundaries as well as JSON payloads.
    const crlfBoundary = sse.indexOf("\r\n\r\n", 15) + 3;
    const midPayload = crlfBoundary + 45;

    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      return new Response(
        chunkedBody([
          sse.slice(0, crlfBoundary),
          sse.slice(crlfBoundary, midPayload),
          sse.slice(midPayload),
        ]),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const output = await new Response(
      streamOpenUI({
        apiUrl: "https://langgraph.example/",
        assistantId: "agent",
        apiKey: "secret",
        input: { messages: [] },
        cleanupThread: false,
      }),
    ).text();

    const events = parseOutput(output);
    expect(events).toEqual([
      {
        type: EventType.RUN_STARTED,
        threadId: expect.any(String),
        runId: "run-1",
      },
      {
        type: EventType.TEXT_MESSAGE_START,
        messageId: "m1",
        role: "assistant",
      },
      {
        type: EventType.TEXT_MESSAGE_CONTENT,
        messageId: "m1",
        delta: "Hel",
      },
      {
        type: EventType.TEXT_MESSAGE_CONTENT,
        messageId: "m1",
        delta: "lo",
      },
      {
        type: EventType.TEXT_MESSAGE_END,
        messageId: "m1",
      },
      {
        type: EventType.RUN_FINISHED,
        threadId: expect.any(String),
        runId: "run-1",
      },
    ]);
    expect(events[0]?.threadId).toBe(events.at(-1)?.threadId);
    expectValidAGUIEvents(events);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    const threadId = events[0]?.type === EventType.RUN_STARTED ? events[0].threadId : undefined;
    expect(String(url)).toBe(`https://langgraph.example/threads/${threadId}/runs/stream`);
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      "x-api-key": "secret",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      assistant_id: "agent",
      input: { messages: [] },
      stream_mode: ["messages-tuple", "updates"],
      stream_subgraphs: true,
      if_not_exists: "create",
      on_disconnect: "cancel",
    });
  });

  it("allows disabling streamSubgraphs via options", async () => {
    const sse = sseFrame("metadata", { run_id: "run-no-sub" });
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      return new Response(sse);
    });
    vi.stubGlobal("fetch", fetchMock);

    await new Response(
      streamOpenUI({
        apiUrl: "https://langgraph.example",
        assistantId: "agent",
        input: { messages: [] },
        streamSubgraphs: false,
        cleanupThread: false,
      }),
    ).text();

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.stream_subgraphs).toBe(false);
  });

  it("accepts messages-tuple event names, null chunks, and failed function_call_output items", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-alias" }),
      sseFrame("messages-tuple", [null, {}]),
      sseFrame("messages-tuple|tools:sub-1", [
        {
          type: "AIMessageChunk",
          id: "m-alias",
          content: "",
          response_metadata: {
            output: [
              {
                type: "function_call",
                call_id: "call-unstreamed",
                name: "web_search",
                arguments: '{"q":"openui"}',
              },
              {
                type: "function_call_output",
                id: "fco-err",
                call_id: "call-unstreamed",
                status: "failed",
                output: "timeout",
              },
            ],
          },
        },
        { langgraph_step: 1 },
      ]),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events.slice(1, -1)).toEqual([
      {
        type: EventType.TOOL_CALL_START,
        toolCallId: "call-unstreamed",
        toolCallName: "web_search",
      },
      {
        type: EventType.TOOL_CALL_ARGS,
        toolCallId: "call-unstreamed",
        delta: '{"q":"openui"}',
      },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-unstreamed" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "fco-err",
        toolCallId: "call-unstreamed",
        content: "timeout",
        role: "tool",
        isError: true,
        error: "timeout",
      },
    ]);
    expectValidAGUIEvents(events);
  });

  it("maps streaming tool_call_chunks (including empty initial args), ToolMessage, and follow-up text", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-tools" }),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "Let me check.",
          // Provisional tool_calls must be ignored while tool_call_chunks is active.
          tool_call_chunks: [{ id: "call-1", name: "", args: "", index: 0 }],
          tool_calls: [{ id: "call-1", name: "", args: {} }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "",
          tool_call_chunks: [{ name: "weather", args: '{"city":', index: 0 }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "",
          tool_call_chunks: [{ args: '"Paris"}', index: 0 }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "ToolMessage",
          id: "tool-msg-1",
          tool_call_id: "call-1",
          content: { temperature: 21 },
          status: "success",
        },
        { langgraph_node: "tools", langgraph_step: 2 },
      ]),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m2",
          content: '<Card title="Paris">21C</Card>',
        },
        { langgraph_node: "model", langgraph_step: 3 },
      ]),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: { messages: [] },
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events).toEqual([
      expect.objectContaining({ type: EventType.RUN_STARTED, runId: "run-tools" }),
      { type: EventType.TEXT_MESSAGE_START, messageId: "m1", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "m1", delta: "Let me check." },
      { type: EventType.TOOL_CALL_START, toolCallId: "call-1", toolCallName: "weather" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "call-1", delta: '{"city":' },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "call-1", delta: '"Paris"}' },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-1" },
      { type: EventType.TEXT_MESSAGE_END, messageId: "m1" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "tool-msg-1",
        toolCallId: "call-1",
        content: '{"temperature":21}',
        role: "tool",
      },
      { type: EventType.TEXT_MESSAGE_START, messageId: "m2", role: "assistant" },
      {
        type: EventType.TEXT_MESSAGE_CONTENT,
        messageId: "m2",
        delta: '<Card title="Paris">21C</Card>',
      },
      { type: EventType.TEXT_MESSAGE_END, messageId: "m2" },
      expect.objectContaining({ type: EventType.RUN_FINISHED, runId: "run-tools" }),
    ]);
    expectValidAGUIEvents(events);
  });

  it("handles complete tool_calls when tool_call_chunks is empty array or omitted and errored ToolMessages", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-complete-tc" }),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "",
          tool_call_chunks: [],
          tool_calls: [{ id: "call-empty", name: "get_time", args: {} }],
        },
        { langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "tool",
          tool_call_id: "call-empty",
          content: "clock offline",
          status: "error",
        },
        { langgraph_step: 2 },
      ]),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events.slice(1, -1)).toEqual([
      { type: EventType.TOOL_CALL_START, toolCallId: "call-empty", toolCallName: "get_time" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "call-empty", delta: "{}" },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-empty" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "tool-result-call-empty",
        toolCallId: "call-empty",
        content: "clock offline",
        role: "tool",
        isError: true,
        error: "clock offline",
      },
    ]);
    expectValidAGUIEvents(events);
  });

  it("maps provider-run function_call_output in response_metadata.output and server_tool_call_result blocks", async () => {
    const sentinel =
      ']]>openui:artifact {"artifact_id":"art-1","type":"report","name":"Q4"}\nroot = ReportView()';
    const sse = [
      sseFrame("metadata", { run_id: "run-provider" }),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m-cloud",
          content: "",
          tool_call_chunks: [
            {
              id: "call-artifact",
              name: "thesys_generate_report",
              args: '{"type":"report"}',
              index: 0,
            },
          ],
        },
        { langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m-cloud",
          content: "",
          tool_call_chunks: [],
          response_metadata: {
            status: "completed",
            output: [
              {
                type: "function_call",
                id: "fc-1",
                call_id: "call-artifact",
                name: "thesys_generate_report",
                arguments: '{"type":"report"}',
              },
              {
                type: "function_call_output",
                id: "fco-1",
                call_id: "call-artifact",
                output: sentinel,
              },
            ],
          },
        },
        { langgraph_step: 1 },
      ]),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "m-cloud",
          content: [
            {
              type: "server_tool_call",
              id: "call-search",
              name: "web_search",
              args: { query: "openui" },
            },
            {
              type: "server_tool_call_result",
              toolCallId: "call-search",
              status: "success",
              output: { results: ["hit"] },
            },
            { type: "text", text: "Done." },
          ],
        },
        { langgraph_step: 1 },
      ]),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events.slice(1, -1)).toEqual([
      {
        type: EventType.TOOL_CALL_START,
        toolCallId: "call-artifact",
        toolCallName: "thesys_generate_report",
      },
      {
        type: EventType.TOOL_CALL_ARGS,
        toolCallId: "call-artifact",
        delta: '{"type":"report"}',
      },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-artifact" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "fco-1",
        toolCallId: "call-artifact",
        content: sentinel,
        role: "tool",
      },
      { type: EventType.TOOL_CALL_START, toolCallId: "call-search", toolCallName: "web_search" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "call-search", delta: '{"query":"openui"}' },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-search" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "tool-result-call-search",
        toolCallId: "call-search",
        content: '{"results":["hit"]}',
        role: "tool",
      },
      { type: EventType.TEXT_MESSAGE_START, messageId: "m-cloud", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "m-cloud", delta: "Done." },
      { type: EventType.TEXT_MESSAGE_END, messageId: "m-cloud" },
    ]);
    expectValidAGUIEvents(events);
  });

  it("handles subgraph messages|<namespace> events including parallel subgraph namespaces", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-sub" }),
      sseFrame("messages", [
        {
          type: "AIMessageChunk",
          id: "root-1",
          content: "",
          tool_call_chunks: [{ id: "call-task-1", name: "task", args: '{"q":"a"}', index: 0 }],
        },
        { langgraph_node: "agent", langgraph_step: 1 },
      ]),
      sseFrame("messages|tools:call-task-1", [
        {
          type: "AIMessageChunk",
          id: "sub1-msg",
          content: "Working on a",
          tool_call_chunks: [{ id: "sub1-tc", name: "lookup", args: '{"x":', index: 0 }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages|tools:call-task-2", [
        {
          type: "AIMessageChunk",
          id: "sub2-msg",
          content: "",
          tool_call_chunks: [{ id: "sub2-tc", name: "other", args: '{"y":1}', index: 0 }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages|tools:call-task-1", [
        {
          type: "AIMessageChunk",
          id: "sub1-msg",
          content: "",
          tool_call_chunks: [{ args: "1}", index: 0 }],
        },
        { langgraph_node: "model", langgraph_step: 1 },
      ]),
      sseFrame("messages|tools:call-task-1", [
        { type: "ToolMessage", id: "sub1-res", tool_call_id: "sub1-tc", content: "alpha" },
        { langgraph_node: "tools", langgraph_step: 2 },
      ]),
      sseFrame("messages", [
        { type: "ToolMessage", id: "root-res", tool_call_id: "call-task-1", content: "sub done" },
        { langgraph_node: "tools", langgraph_step: 2 },
      ]),
      sseFrame("messages", [
        { type: "AIMessageChunk", id: "root-2", content: "All set" },
        { langgraph_node: "agent", langgraph_step: 3 },
      ]),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events.slice(1, -1)).toEqual([
      { type: EventType.TOOL_CALL_START, toolCallId: "call-task-1", toolCallName: "task" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "call-task-1", delta: '{"q":"a"}' },
      { type: EventType.TEXT_MESSAGE_START, messageId: "sub1-msg", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "sub1-msg", delta: "Working on a" },
      { type: EventType.TOOL_CALL_START, toolCallId: "sub1-tc", toolCallName: "lookup" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "sub1-tc", delta: '{"x":' },
      { type: EventType.TEXT_MESSAGE_END, messageId: "sub1-msg" },
      { type: EventType.TOOL_CALL_START, toolCallId: "sub2-tc", toolCallName: "other" },
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "sub2-tc", delta: '{"y":1}' },
      // Index 0 in tools:call-task-1 must still resolve to sub1-tc, not sub2-tc.
      { type: EventType.TOOL_CALL_ARGS, toolCallId: "sub1-tc", delta: "1}" },
      { type: EventType.TOOL_CALL_END, toolCallId: "sub1-tc" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "sub1-res",
        toolCallId: "sub1-tc",
        content: "alpha",
        role: "tool",
      },
      { type: EventType.TOOL_CALL_END, toolCallId: "call-task-1" },
      {
        type: EventType.TOOL_CALL_RESULT,
        messageId: "root-res",
        toolCallId: "call-task-1",
        content: "sub done",
        role: "tool",
      },
      { type: EventType.TEXT_MESSAGE_START, messageId: "root-2", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "root-2", delta: "All set" },
      { type: EventType.TOOL_CALL_END, toolCallId: "sub2-tc" },
      { type: EventType.TEXT_MESSAGE_END, messageId: "root-2" },
    ]);
    expectValidAGUIEvents(events);
  });

  it("marks interrupted runs on __interrupt__ in updates and updates|<namespace> while ignoring regular updates", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-int" }),
      sseFrame("messages", [
        { type: "AIMessageChunk", id: "m1", content: "Waiting..." },
        { langgraph_step: 1 },
      ]),
      sseFrame("updates", { agent: { messages: [] } }),
      sseFrame("updates|tools:sub-1", {
        __interrupt__: [{ id: "int-1", value: { message: "Approve deploy?" }, resumable: true }],
      }),
      sseFrame("updates", {
        __interrupt__: [{ id: "int-1", value: { message: "Approve deploy?" }, resumable: true }],
      }),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events).toEqual([
      expect.objectContaining({ type: EventType.RUN_STARTED, runId: "run-int" }),
      { type: EventType.TEXT_MESSAGE_START, messageId: "m1", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "m1", delta: "Waiting..." },
      { type: EventType.TEXT_MESSAGE_END, messageId: "m1" },
      {
        type: EventType.RUN_FINISHED,
        threadId: expect.any(String),
        runId: "run-int",
        outcome: {
          type: "interrupt",
          interrupts: [
            {
              id: "int-1",
              reason: "interrupt",
              message: "Approve deploy?",
              metadata: {
                value: { message: "Approve deploy?" },
                resumable: true,
                namespace: "tools:sub-1",
              },
            },
          ],
        },
      },
    ]);
    expectValidAGUIEvents(events);
  });

  it("maps SSE error events to RUN_ERROR without emitting RUN_FINISHED and respects debug redaction", async () => {
    const sse = [
      sseFrame("metadata", { run_id: "run-err" }),
      sseFrame("messages", [{ type: "AIMessageChunk", id: "m1", content: "Partial" }, {}]),
      sseFrame("error", { error: "GraphRecursionError", message: "Recursion limit reached" }),
    ].join("");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(sse)),
    );

    const redacted = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          cleanupThread: false,
        }),
      ).text(),
    );
    expect(redacted).toEqual([
      expect.objectContaining({ type: EventType.RUN_STARTED, runId: "run-err" }),
      { type: EventType.TEXT_MESSAGE_START, messageId: "m1", role: "assistant" },
      { type: EventType.TEXT_MESSAGE_CONTENT, messageId: "m1", delta: "Partial" },
      { type: EventType.TEXT_MESSAGE_END, messageId: "m1" },
      { type: EventType.RUN_ERROR, message: "LangGraph run failed" },
    ]);
    expectValidAGUIEvents(redacted);

    const detailed = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          debug: true,
          cleanupThread: false,
        }),
      ).text(),
    );
    expect(detailed.at(-1)).toEqual({
      type: EventType.RUN_ERROR,
      message: "Recursion limit reached",
      code: "GraphRecursionError",
    });
    expectValidAGUIEvents(detailed);
  });

  it("redacts HTTP failure internals by default", async () => {
    const fetchMock = vi.fn(async () => new Response("assistant not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    const output = await new Response(
      streamOpenUI({
        apiUrl: "https://langgraph.example",
        assistantId: "missing-agent",
        input: {},
        cleanupThread: false,
      }),
    ).text();

    expect(parseOutput(output)).toEqual([
      {
        type: EventType.RUN_ERROR,
        message: "Unable to complete LangGraph run",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("includes assistant hints only when debug errors are enabled", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/runs/stream")) return new Response("assistant not found", { status: 404 });
      if (url.endsWith("/assistants/search")) {
        return Response.json([{ graph_id: "weather-agent" }, { graph_id: "research-agent" }]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const output = await new Response(
      streamOpenUI({
        apiUrl: "https://langgraph.example",
        assistantId: "missing-agent",
        input: {},
        debug: true,
        cleanupThread: false,
      }),
    ).text();

    expect(parseOutput(output)).toEqual([
      {
        type: EventType.RUN_ERROR,
        message: expect.stringContaining(
          'Configured assistant "missing-agent" is not registered on this LangGraph server; available graph ids: weather-agent, research-agent',
        ),
      },
    ]);
  });

  it("deletes its temporary LangGraph thread after completion by default", async () => {
    let finishDelete: (() => void) | undefined;
    const deleteGate = new Promise<void>((resolve) => {
      finishDelete = resolve;
    });
    const waitUntil = vi.fn<(task: Promise<void>) => void>();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/runs/stream")) {
        return new Response(sseFrame("metadata", { run_id: "run-cleanup" }));
      }
      if (init?.method === "DELETE") {
        await deleteGate;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const outputPromise = new Response(
      streamOpenUI({
        apiUrl: "https://langgraph.example",
        assistantId: "agent",
        input: {},
        waitUntil,
      }),
    ).text();
    let responseClosed = false;
    void outputPromise.then(() => {
      responseClosed = true;
    });

    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true),
    );
    expect(responseClosed).toBe(false);
    expect(waitUntil).toHaveBeenCalledTimes(1);

    finishDelete?.();
    const events = parseOutput(await outputPromise);

    expect(responseClosed).toBe(true);
    const threadId = events[0]?.type === EventType.RUN_STARTED ? events[0].threadId : undefined;
    const deleteCall = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(String(deleteCall?.[0])).toBe(`https://langgraph.example/threads/${threadId}`);
  });

  it.each([
    ["an empty stream", ""],
    ["a metadata event without run_id", sseFrame("metadata", {})],
  ])("rejects %s instead of fabricating a run id", async (_label, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body)),
    );

    const events = parseOutput(
      await new Response(
        streamOpenUI({
          apiUrl: "https://langgraph.example",
          assistantId: "agent",
          input: {},
          debug: true,
          cleanupThread: false,
        }),
      ).text(),
    );

    expect(events).toEqual([
      { type: EventType.RUN_ERROR, message: expect.stringMatching(/run id|run metadata/i) },
    ]);
  });

  it("aborts upstream requests when the consumer cancels", async () => {
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Response(abortableBody(init?.signal));
    });
    vi.stubGlobal("fetch", fetchMock);

    const reader = streamOpenUI({
      apiUrl: "https://langgraph.example",
      assistantId: "agent",
      input: {},
      cleanupThread: false,
    }).getReader();

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await reader.cancel();

    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(true);
  });

  it("registers and awaits thread cleanup when the consumer cancels after run start", async () => {
    const waitUntil = vi.fn<(task: Promise<void>) => void>();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/runs/stream")) {
        const encoder = new TextEncoder();
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode(sseFrame("metadata", { run_id: "run-cancel-cleanup" })),
              );
              init?.signal?.addEventListener(
                "abort",
                () => controller.error(new DOMException("Aborted", "AbortError")),
                { once: true },
              );
            },
          }),
        );
      }
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const reader = streamOpenUI({
      apiUrl: "https://langgraph.example",
      assistantId: "agent",
      input: {},
      waitUntil,
    }).getReader();

    const started = await reader.read();
    expect(parseOutput(new TextDecoder().decode(started.value))).toEqual([
      expect.objectContaining({ type: EventType.RUN_STARTED, runId: "run-cancel-cleanup" }),
    ]);
    await reader.cancel();

    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("closes the relay when the caller signal aborts while output is backpressured", async () => {
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(sseFrame("metadata", { run_id: "run-abort" })),
            );
            init?.signal?.addEventListener(
              "abort",
              () => controller.error(new DOMException("Aborted", "AbortError")),
              { once: true },
            );
          },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const callerAbort = new AbortController();
    const outputReader = streamOpenUI({
      apiUrl: "https://langgraph.example",
      assistantId: "agent",
      input: {},
      signal: callerAbort.signal,
      cleanupThread: false,
    }).getReader();

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    callerAbort.abort();

    await expect(outputReader.read()).resolves.toEqual({ done: true, value: undefined });
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(true);
  });

  it("waits for downstream demand before pulling subsequent chunks from the upstream stream", async () => {
    let upstreamPulls = 0;
    const textEncoder = new TextEncoder();
    const eventBody = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          upstreamPulls += 1;
          if (upstreamPulls === 1) {
            controller.enqueue(
              textEncoder.encode(sseFrame("metadata", { run_id: "run-backpressure" })),
            );
          } else {
            controller.enqueue(
              textEncoder.encode(
                sseFrame("messages", [{ type: "AIMessageChunk", id: "m1", content: "Hi" }, {}]),
              ),
            );
            controller.close();
          }
        },
      },
      { highWaterMark: 0 },
    );
    const fetchMock = vi.fn(async () => new Response(eventBody));
    vi.stubGlobal("fetch", fetchMock);

    const outputReader = streamOpenUI({
      apiUrl: "https://langgraph.example",
      assistantId: "agent",
      input: {},
      cleanupThread: false,
    }).getReader();

    await vi.waitFor(() => expect(upstreamPulls).toBe(1));
    // Must not pull the message chunk until the consumer pulls RUN_STARTED.
    expect(upstreamPulls).toBe(1);

    const start = await outputReader.read();
    expect(parseOutput(new TextDecoder().decode(start.value))).toEqual([
      expect.objectContaining({ type: EventType.RUN_STARTED, runId: "run-backpressure" }),
    ]);

    const rest: AGUIEvent[] = [];
    while (true) {
      const { done, value } = await outputReader.read();
      if (done) break;
      rest.push(...parseOutput(new TextDecoder().decode(value)));
    }
    expect(upstreamPulls).toBe(2);
    expect(rest.map((e) => e.type)).toEqual([
      EventType.TEXT_MESSAGE_START,
      EventType.TEXT_MESSAGE_CONTENT,
      EventType.TEXT_MESSAGE_END,
      EventType.RUN_FINISHED,
    ]);
  });
});

function sseFrame(event: string, data: unknown, newline = "\n"): string {
  return `event: ${event}${newline}data: ${JSON.stringify(data)}${newline}${newline}`;
}

function chunkedBody(chunks: string[]): ReadableStream<Uint8Array> {
  const textEncoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(textEncoder.encode(chunk));
      controller.close();
    },
  });
}

function abortableBody(signal?: AbortSignal | null): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      signal?.addEventListener(
        "abort",
        () => controller.error(new DOMException("Aborted", "AbortError")),
        { once: true },
      );
    },
  });
}

function parseOutput(output: string): AGUIEvent[] {
  return output
    .trim()
    .split("\n\n")
    .filter(Boolean)
    .map((frame) => JSON.parse(frame.replace(/^data: /, "")) as AGUIEvent);
}

function expectValidAGUIEvents(events: AGUIEvent[]): void {
  for (const event of events) {
    expect(EventSchemas.safeParse(event).success, JSON.stringify(event)).toBe(true);
  }
}
