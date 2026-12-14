import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { appTools } from "../lib/app-tools";
import { cloudInstructions } from "../lib/cloud-prompt";
import { DEFAULT_MODEL, requiredEnv } from "../lib/env";

export default defineEventHandler(async (event) => {
  const { messages } = await readBody<{ messages?: ChatCompletionMessageParam[] }>(event);

  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json(
      { error: { message: "messages must be a non-empty ChatCompletionMessageParam[]" } },
      { status: 400 },
    );
  }

  // Stop the model when the browser stops reading (the Stop button).
  const abort = new AbortController();
  event.node.res.on("close", () => abort.abort());

  try {
    const client = new OpenAI({
      baseURL: "https://api.thesys.dev/v1/embed",
      apiKey: requiredEnv("THESYS_API_KEY"),
    });

    // runTools requests a completion, runs the tools the model calls, sends their results back,
    // and repeats until the model answers.
    const runner = client.chat.completions.runTools(
      {
        model: DEFAULT_MODEL,
        messages: [{ role: "system", content: cloudInstructions() }, ...messages],
        tools: appTools,
        stream: true,
      },
      { signal: abort.signal, maxChatCompletions: 5 },
    );

    // Wait for the first chunk, so a rejected key or rate limit returns as an HTTP error the chat
    // can show instead of failing mid-stream.
    // The stream gets only the chunks emitted after it is made, so make it before waiting.
    const stream = runner.toReadableStream();
    await Promise.race([runner.emitted("chunk"), runner.done()]);

    // Every completion's chunks, one JSON object per line.
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: (error as { status?: number }).status ?? 500 },
    );
  }
});
