import { EventType } from "@tanstack/ai/client";
import type { UIMessage } from "@tanstack/ai-angular";

export const textOf = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.content : "")).join("");

/** TanStack AI fetcher: posts the thread to /api/chat as OpenAI messages and maps its Chat Completions SSE to text events. */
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
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    const lines = (buffer + read.value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      const chunk = JSON.parse(line.slice(6)) as {
        error?: string;
        choices?: { delta?: { content?: string | null } }[];
      };
      if (chunk.error) throw new Error(chunk.error);
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) yield { type: EventType.TEXT_MESSAGE_CONTENT, messageId: runId, delta } as const;
    }
  }
}
