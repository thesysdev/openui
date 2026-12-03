import type { ChatCompletionChunk } from "openai/resources/chat/completions";
import { isUIOutput, unwrapOpenUIFence } from "../autofix/diagnostics";
import { HeldText } from "../autofix/held-text";
import type { StreamAdapter } from "../autofix/types";

/** Create a correction or stop chunk with the original completion's routing fields. */
export function correctionChunk(
  template: ChatCompletionChunk,
  index: number,
  content: string | null,
): ChatCompletionChunk {
  return {
    id: template.id,
    object: template.object,
    created: template.created,
    model: template.model,
    ...(template.service_tier !== undefined && { service_tier: template.service_tier }),
    choices: [
      {
        index,
        delta: content === null ? {} : { content },
        finish_reason: content === null ? "stop" : null,
      },
    ],
  };
}

type Held = { id: string; index: number; repair: boolean; text: HeldText };

/** Preserve Chat Completions chunks and repair text before a successful final choice closes. */
export const openAIAdapter: StreamAdapter<ChatCompletionChunk> = {
  protocol: "openai-chat-completions",
  async *transform(source, fix) {
    const texts = new Map<string, HeldText>();
    const hasTools = new Set<string>();
    const failed = new Set<string>();
    const done = new Set<string>();

    // Release deferred endings, optionally inserting a repair before the held text.
    async function* release(
      template: ChatCompletionChunk,
      held: Held[],
    ): AsyncGenerator<ChatCompletionChunk> {
      for (const { id, index, repair, text } of held) {
        if (repair && text.text != null && isUIOutput(text.text)) {
          const result = await fix(text.text);
          if (result.status === "fixed") {
            yield correctionChunk(template, index, `\n${unwrapOpenUIFence(result.content)}\n`);
          }
        }
        const rest = text.release();
        if (rest) yield correctionChunk(template, index, rest);
        done.add(id);
        texts.delete(id);
        yield correctionChunk(template, index, null);
      }
    }

    for await (const chunk of source) {
      const held: Held[] = [];
      const choices = chunk.choices.map((choice) => {
        const id = JSON.stringify([chunk.id, choice.index]);
        if (done.has(id)) return choice;
        let text = texts.get(id);
        if (!text) texts.set(id, (text = new HeldText()));

        // Tools mean this choice is not the final UI answer.
        if (choice.delta.tool_calls?.length || choice.delta.function_call) hasTools.add(id);
        if (choice.delta.refusal != null) failed.add(id);

        // Hold the closing fence so a later repair stays inside it.
        const incoming = choice.delta.content ?? "";
        const shown = text.push(incoming);
        if (shown !== incoming) choice = { ...choice, delta: { ...choice.delta, content: shown } };

        if (!choice.finish_reason) return choice;
        const repair =
          choice.finish_reason === "stop" &&
          !hasTools.has(id) &&
          !failed.has(id) &&
          text.text != null &&
          isUIOutput(text.text);
        // Hold endings until repair and/or the held text are emitted.
        if (repair || text.holding) {
          held.push({ id, index: choice.index, repair, text });
          return { ...choice, finish_reason: null };
        }
        done.add(id);
        return choice;
      });

      yield { ...chunk, choices };
      yield* release(chunk, held);
    }
  },
};
