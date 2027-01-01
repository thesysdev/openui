import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, stepCountIs, streamText } from "ai";
import { createMcpBob } from "../../../lib/bob";
import { createForgeTools } from "../../../lib/chat-tools";
import { forgePrompt } from "../../../lib/prompt";

export const runtime = "nodejs";

// OpenUI Gateway by default; set OPENUI_BASE_URL to point at any OpenAI-compatible
// Chat Completions endpoint (for example an on-prem gateway).
const openai = createOpenAI({
  baseURL: process.env.OPENUI_BASE_URL || "https://api.thesys.dev/v1",
  apiKey: process.env.THESYS_API_KEY,
});

export async function POST(req: Request) {
  const { messages } = await req.json();

  const result = streamText({
    model: openai.chat(process.env.OPENUI_MODEL || "openai/gpt-5.5"),
    system: forgePrompt(),
    messages: await convertToModelMessages(messages),
    tools: createForgeTools(createMcpBob()),
    stopWhen: stepCountIs(5),
  });

  return result.toUIMessageStreamResponse({
    // Pass the real error (for example a rejected key) to the client instead of the SDK's generic text.
    onError: (error) => (error instanceof Error ? error.message : String(error)),
  });
}
