import { EventType } from "@tanstack/ai/client";
import type { UIMessage } from "@tanstack/ai-angular";

export const textOf = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.content : "")).join("");

type Chunk = { id?: string; choices?: { delta?: { content?: string | null } }[] };

/** TanStack AI fetcher: posts the thread to /api/chat as OpenAI messages and turns the answer's text into text events. */
export async function* fetcher(
  { messages, runId }: { messages: UIMessage[]; runId: string },
  { signal }: { signal: AbortSignal },
) {
  const thread = messages
    .map((message) => ({ role: message.role, content: textOf(message) }))
    .filter((message) => message.content);
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: thread }),
    signal,
  });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      body.error?.message ?? body.error ?? `Request failed with status ${response.status}`,
    );
  }
  // runTools' stream: one chat completion chunk per line, from each completion of the run (tool
  // results come as chunks without choices).
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let completion: string | undefined;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    const lines = (buffer + read.value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const chunk = JSON.parse(line) as Chunk;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (!delta) continue;
      // Text from an earlier completion (before a tool call) ends its own line.
      if (completion && chunk.id !== completion)
        yield { type: EventType.TEXT_MESSAGE_CONTENT, messageId: runId, delta: "\n" } as const;
      completion = chunk.id;
      yield { type: EventType.TEXT_MESSAGE_CONTENT, messageId: runId, delta } as const;
    }
  }
}
