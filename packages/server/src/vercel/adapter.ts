import type { UIMessageChunk } from "ai";
import { isUIOutput, unwrapOpenUIFence } from "../autofix/diagnostics";
import { HeldText } from "../autofix/held-text";
import type { StreamAdapter } from "../autofix/types";

/** Preserve AI SDK UI message chunks and repair text before a successful final step closes. */
export const vercelAIAdapter: StreamAdapter<UIMessageChunk> = {
  protocol: "vercel-ai",
  async *transform(source, fix) {
    const texts = new Map<string, HeldText>();
    let held: UIMessageChunk[] = [];
    let hasTools = false;
    let failed = false;

    // Release deferred endings, optionally inserting a repair before the held text.
    async function* release(repair = false): AsyncGenerator<UIMessageChunk> {
      for (const event of held) {
        if (event.type === "text-end") {
          const text = texts.get(event.id);
          if (repair && text?.text != null && isUIOutput(text.text)) {
            const result = await fix(text.text);
            if (result.status === "fixed") {
              yield {
                type: "text-delta",
                id: event.id,
                delta: `\n${unwrapOpenUIFence(result.content)}\n`,
              };
            }
          }
          const rest = text?.release();
          if (rest) yield { type: "text-delta", id: event.id, delta: rest };
        }
        yield event;
      }
      held = [];
      texts.clear();
    }

    for await (const event of source) {
      // New step; the previous one was not the final answer.
      if (event.type === "start" || event.type === "start-step") {
        yield* release();
        hasTools = false;
        if (event.type === "start") failed = false;
      }
      if (event.type === "text-start") texts.set(event.id, new HeldText());
      if (event.type === "text-delta") {
        const text = texts.get(event.id);
        // Hold the closing fence so a later repair stays inside it.
        if (text) {
          const delta = text.push(event.delta);
          if (delta === event.delta) yield event;
          else if (delta) yield { ...event, delta };
          continue;
        }
      }
      // Tools mean this step is not the final UI answer.
      if (event.type.startsWith("tool-")) hasTools = true;
      if (event.type === "error" || event.type === "abort") {
        failed = true;
        yield* release();
      }
      // Hold endings until the stream finishes.
      if (event.type === "text-end" || event.type === "finish-step") {
        held.push(event);
        continue;
      }
      if (event.type === "finish") {
        yield* release(event.finishReason === "stop" && !failed && !hasTools);
      }
      yield event;
    }
    // EOF without a successful finish: flush without repair.
    yield* release();
  },
};
