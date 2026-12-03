import type { StreamAdapter } from "./types";

// LangGraph's own encoding: a LangChain message as `toDict()`'s fields plus its type.
function stringifyAsDict(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, json: unknown) {
    const raw = this[key] as { toDict?: () => { type: string; data: object } } | null;
    if (typeof raw?.toDict !== "function") return json;
    const { type, data } = raw.toDict();
    return { ...data, type };
  });
}

interface SSEFormat {
  event(chunk: unknown): string;
  /** Sent after the last event. */
  done?: string;
  /** A failure as a last event. Without it, the body errors. */
  error?(error: unknown): string;
}

const dataOnly: SSEFormat = {
  event: (chunk) => `data: ${JSON.stringify(chunk)}\n\n`,
  done: "data: [DONE]\n\n",
};

const formats: Record<StreamAdapter<unknown>["protocol"], SSEFormat> = {
  "openai-chat-completions": dataOnly,
  "vercel-ai": dataOnly,
  // As `graph.stream(..., { streamMode: "messages", encoding: "text/event-stream" })` writes it.
  langgraph: {
    event: (chunk) => `event: messages\ndata: ${stringifyAsDict(chunk)}\n\n`,
    error: (error) => {
      const { name, message } =
        error instanceof Error ? error : { name: "Error", message: JSON.stringify(error) };
      return `event: error\ndata: ${JSON.stringify({ error: name, message })}\n\n`;
    },
  },
};

// Convert a supported event stream to SSE without changing its event objects.
export function toSSE<T>(
  chunks: AsyncIterable<T>,
  protocol: StreamAdapter<unknown>["protocol"],
  cancel: (reason?: unknown) => void,
): Response {
  const iterator = chunks[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  const format = formats[protocol];
  return new Response(
    new ReadableStream<Uint8Array>({
      // Pull and frame one native event at a time, respecting consumer backpressure.
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) {
            if (format.done) controller.enqueue(encoder.encode(format.done));
            controller.close();
          } else {
            controller.enqueue(encoder.encode(format.event(next.value)));
          }
        } catch (error) {
          if (!format.error) return controller.error(error);
          controller.enqueue(encoder.encode(format.error(error)));
          controller.close();
        }
      },
      cancel(reason) {
        cancel(reason);
        void iterator.return?.().catch(() => {});
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
        ...(protocol === "vercel-ai" && { "x-vercel-ai-ui-message-stream": "v1" }),
      },
    },
  );
}
