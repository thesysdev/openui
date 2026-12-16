import { createOpenAI } from "@ai-sdk/openai";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { baseUrl, dashboards, userId } from "../../../lib/openui";
import { chatPrompt } from "../../../lib/prompt";

export const runtime = "nodejs";

// The dashboard tools run the build inside this request; give it time to finish.
export const maxDuration = 300;

export async function POST(request: Request) {
  // assistant-ui sends the whole thread; the browser keeps it.
  const { messages } = (await request.json()) as { messages: UIMessage[] };
  const apiKey = process.env.THESYS_API_KEY;
  // The chat shows a failed response's body as the error.
  if (!apiKey)
    return new Response("Set THESYS_API_KEY in .env.local, then restart.", { status: 500 });

  // The chat runs on OpenUI Gateway's Chat Completions API, with the same key as the dashboards.
  const gateway = createOpenAI({ apiKey, baseURL: `${baseUrl}/v1` });
  // create_dashboard, edit_dashboard and get_dashboard, as this user. Streamed, so the card opens
  // the dashboard as soon as it has an id; the request's signal stops a build when the chat ends.
  const tools = await dashboards.tools(
    { userId: userId() },
    { stream: true, signal: request.signal },
  );

  const result = streamText({
    model: gateway.chat(process.env.OPENUI_MODEL || "google/gemini-4-neon-free"),
    system: chatPrompt,
    messages: await convertToModelMessages(messages, { tools }),
    tools,
    // Calls the dashboard tools the model asks for, then lets it reply.
    stopWhen: stepCountIs(4),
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
