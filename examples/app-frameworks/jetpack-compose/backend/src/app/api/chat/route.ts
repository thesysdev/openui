import { systemPrompt } from "@/library";
import OpenAI from "openai";

// OpenUI Cloud by default. To use another OpenAI-compatible endpoint, set LLM_BASE_URL,
// LLM_API_KEY and LLM_MODEL (see env.example).
const baseURL = process.env.LLM_BASE_URL ?? "https://api.thesys.dev/v1/embed";
const apiKey = process.env.LLM_BASE_URL ? process.env.LLM_API_KEY : process.env.THESYS_API_KEY;
const model = process.env.LLM_MODEL ?? "google/gemini-3.6-flash-free";

export async function POST(req: Request) {
  if (!apiKey) {
    return Response.json({ error: "THESYS_API_KEY is not configured" }, { status: 500 });
  }
  const client = new OpenAI({ apiKey, baseURL });
  // Earlier assistant turns are their OpenUI Lang; a submitted form arrives in the user turn.
  const { messages } = await req.json();

  // A rejected key, rate limit, or bad request fails here, before streaming starts.
  // Return it as JSON so the app can show the real reason.
  let stream;
  try {
    stream = await client.chat.completions.create({
      model,
      stream: true,
      messages: [{ role: "system", content: systemPrompt() }, ...messages],
    });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status },
    );
  }

  // Each chunk is an SSE frame: data: {"delta": "..."}, then data: {"done": true}.
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      let reply = "";
      try {
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            reply += delta;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
          }
        }
        console.info("[OpenUI Lang] reply:\n" + reply);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`));
      }
      controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}
