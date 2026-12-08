import { appTools } from "$lib/server/app-tools";
import { cloudInstructions } from "$lib/server/cloud-prompt";
import { DEFAULT_MODEL, requiredEnv } from "$lib/server/env";
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async ({ request }) => {
  const { messages } = (await request.json()) as {
    messages?: ChatCompletionMessageParam[];
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json(
      { error: { message: "messages must be a non-empty ChatCompletionMessageParam[]" } },
      { status: 400 },
    );
  }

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
      { maxChatCompletions: 5 },
    );

    // Wait for the first chunk, so a rejected key or rate limit returns as an HTTP error the chat
    // can show instead of failing mid-stream.
    // The stream gets only the chunks emitted after it is made, so make it before waiting.
    const stream = runner.toReadableStream();
    await Promise.race([runner.emitted("chunk"), runner.done()]);

    // Every completion's chunks, one JSON object per line. The Stop button cancels this stream,
    // which aborts the run.
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache, no-transform" },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: (error as { status?: number }).status ?? 500 },
    );
  }
};
