import { createOpenAI } from "@ai-sdk/openai";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { chatDataTools } from "../../../lib/chat-tools";
import { baseUrl, dashboards, userId } from "../../../lib/openui";
import { chatPrompt, openDashboardPrompt } from "../../../lib/prompt";

export const runtime = "nodejs";

// The dashboard tools run the build inside this request; give it time to finish.
export const maxDuration = 300;

export async function POST(request: Request) {
  // assistant-ui sends the whole thread; the browser keeps it.
  const { messages, dashboard } = (await request.json()) as {
    messages: UIMessage[];
    dashboard?: { id: string; name?: string };
  };
  const apiKey = process.env.THESYS_API_KEY;
  // The chat shows a failed response's body as the error.
  if (!apiKey)
    return new Response("Set THESYS_API_KEY in .env.local, then restart.", { status: 500 });

  // The chat runs on OpenUI Gateway's Chat Completions API, with the same key as the dashboards.
  const gateway = createOpenAI({ apiKey, baseURL: `${baseUrl}/v1` });
  // Streamed, so the card opens the dashboard once it has an id; the signal stops a build.
  const dashboardTools = await dashboards.tools(
    { userId: userId() },
    { stream: true, signal: request.signal },
  );
  const tools = {
    ...chatDataTools(userId(), request.signal),
    ...dashboardTools,
  };

  const result = streamText({
    model: gateway.chat(process.env.OPENUI_MODEL || "google/gemini-4-neon-free"),
    system: chatPrompt + (dashboard ? openDashboardPrompt(dashboard) : ""),
    messages: await convertToModelMessages(messages, { tools }),
    tools,
    stopWhen: stepCountIs(10),
    abortSignal: request.signal,
  });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      // Pass the real error (for example a rejected key) to the chat instead of the SDK's generic text.
      onError: (error) => (error instanceof Error ? error.message : String(error)),
    }),
  });
}
