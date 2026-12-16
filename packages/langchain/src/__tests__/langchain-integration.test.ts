import { EventSchemas, EventType, type AGUIEvent } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLangChainStreamResponse } from "../request-handler";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LangGraph to AG-UI integration", () => {
  it("streams preamble, tool result, provider output, subgraph tokens, and final UI end-to-end", async () => {
    const upstreamSSE = [
      `event: metadata\ndata: ${JSON.stringify({ run_id: "run-1", thread_id: "t-1" })}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "Let me check the weather.",
          tool_call_chunks: [{ id: "call-1", name: "get_weather", args: '{"city":', index: 0 }],
        },
        { langgraph_node: "model_request", langgraph_step: 1 },
      ])}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        {
          type: "AIMessageChunk",
          id: "m1",
          content: "",
          tool_call_chunks: [{ args: '"Paris"}', index: 0 }],
        },
        { langgraph_node: "model_request", langgraph_step: 1 },
      ])}\n\n`,
      `event: messages|tools:call-1\ndata: ${JSON.stringify([
        { type: "AIMessageChunk", id: "sub-1", content: "Checking station..." },
        { langgraph_node: "sub_model", langgraph_step: 1 },
      ])}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        { type: "ToolMessage", id: "tool-1", tool_call_id: "call-1", content: { temperature: 21 } },
        { langgraph_node: "tools", langgraph_step: 2 },
      ])}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        {
          type: "AIMessageChunk",
          id: "m2",
          content: "",
          tool_call_chunks: [
            { id: "call-art", name: "thesys_generate_report", args: '{"type":"report"}', index: 0 },
          ],
        },
        { langgraph_node: "model_request", langgraph_step: 3 },
      ])}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        {
          type: "AIMessageChunk",
          id: "m2",
          content: "",
          tool_call_chunks: [],
          response_metadata: {
            output: [
              {
                type: "function_call_output",
                id: "fco-1",
                call_id: "call-art",
                output: "artifact-ok",
              },
            ],
          },
        },
        { langgraph_node: "model_request", langgraph_step: 3 },
      ])}\n\n`,
      `event: messages\ndata: ${JSON.stringify([
        { type: "AIMessageChunk", id: "m2", content: '<Card title="Paris">21C</Card>' },
        { langgraph_node: "model_request", langgraph_step: 3 },
      ])}\n\n`,
    ].join("");

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith("/runs/stream")) return new Response(upstreamSSE);
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("https://app.example/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ id: "u1", role: "user", content: "Weather in Paris" }],
      }),
    });

    const response = await createLangChainStreamResponse(request, {
      apiUrl: "https://langgraph.example",
      assistantId: "agent",
    });

    const relayed = parseOutput(await response.text());

    expect(relayed.map((event) => event.type)).toEqual([
      EventType.RUN_STARTED,
      EventType.TEXT_MESSAGE_START,
      EventType.TEXT_MESSAGE_CONTENT,
      EventType.TOOL_CALL_START,
      EventType.TOOL_CALL_ARGS,
      EventType.TOOL_CALL_ARGS,
      EventType.TEXT_MESSAGE_END,
      EventType.TEXT_MESSAGE_START,
      EventType.TEXT_MESSAGE_CONTENT,
      EventType.TOOL_CALL_END,
      EventType.TEXT_MESSAGE_END,
      EventType.TOOL_CALL_RESULT,
      EventType.TOOL_CALL_START,
      EventType.TOOL_CALL_ARGS,
      EventType.TOOL_CALL_END,
      EventType.TOOL_CALL_RESULT,
      EventType.TEXT_MESSAGE_START,
      EventType.TEXT_MESSAGE_CONTENT,
      EventType.TEXT_MESSAGE_END,
      EventType.RUN_FINISHED,
    ]);
    expect(relayed.every((event) => EventSchemas.safeParse(event).success)).toBe(true);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });
});

function parseOutput(output: string): AGUIEvent[] {
  return output
    .trim()
    .split("\n\n")
    .filter(Boolean)
    .map((frame) => JSON.parse(frame.replace(/^data: /, "")) as AGUIEvent);
}
