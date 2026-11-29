import type { AIMessageChunk, BaseMessage, MessageContent } from "@langchain/core/messages";
import { isUIOutput, unwrapOpenUIFence } from "../autofix/diagnostics";
import { HeldText } from "../autofix/held-text";
import type { StreamAdapter } from "../autofix/types";

/** What `graph.stream(input, { streamMode: "messages" })` yields: a message, and its run's metadata. */
export type LangGraphMessageChunk = [message: BaseMessage, metadata: Record<string, unknown>];

// New messages are built with the streamed message's own class, so this never loads @langchain/core.

/** A message's text: its string content, or its text blocks joined. */
function messageText({ content }: BaseMessage): string {
  if (typeof content === "string") return content;
  return content
    .map((block) => (block.type === "text" ? String(block["text"] ?? "") : ""))
    .join("");
}

/** A copy of `message` with `text` as its text, keeping its class and every other field. */
function withText(message: BaseMessage, text: string): BaseMessage {
  let placed = false;
  const content: MessageContent =
    typeof message.content === "string"
      ? text
      : message.content.flatMap((block) => {
          if (block.type !== "text") return [block];
          if (placed || !text) return [];
          placed = true;
          return [{ ...block, text }];
        });
  const copy = Object.create(Object.getPrototypeOf(message) as object) as BaseMessage;
  return Object.assign(copy, message, { content });
}

/** A text-only message of the same class and id, which LangGraph clients add to that message. */
function textMessage(template: BaseMessage, text: string): BaseMessage {
  const Message = template.constructor as new (fields: {
    content: string;
    id?: string;
  }) => BaseMessage;
  return new Message({ content: text, id: template.id });
}

function callsTools(message: BaseMessage): boolean {
  const { tool_calls, tool_call_chunks, invalid_tool_calls } = message as Partial<AIMessageChunk>;
  return Boolean(tool_calls?.length || tool_call_chunks?.length || invalid_tool_calls?.length);
}

/** The AI message being streamed. */
interface Streaming {
  key: unknown;
  text: HeldText;
  tools: boolean;
  /** Its latest chunk, which the repair and the held text copy. */
  last: LangGraphMessageChunk;
}

/**
 * Preserve LangGraph `messages` chunks and repair an AI message's UI once it is done: when the
 * next message starts or the run ends. Messages that call tools aren't repaired.
 */
export const langGraphStreamAdapter: StreamAdapter<LangGraphMessageChunk> = {
  protocol: "langgraph",
  async *transform(source, fix) {
    let streaming: Streaming | undefined;

    // Release a finished message's held text, inserting a repair before it.
    async function* finish(): AsyncGenerator<LangGraphMessageChunk> {
      if (!streaming) return;
      const { text, tools, last } = streaming;
      const [template, metadata] = last;
      streaming = undefined;
      if (!tools && text.text != null && isUIOutput(text.text)) {
        const result = await fix(text.text);
        if (result.status === "fixed") {
          yield [textMessage(template, `\n${unwrapOpenUIFence(result.content)}\n`), metadata];
        }
      }
      const held = text.release();
      if (held) yield [textMessage(template, held), metadata];
    }

    for await (const chunk of source) {
      const [message, metadata] = chunk;
      // A tool result or another message: the AI message before it is done.
      if (message.type !== "ai") {
        yield* finish();
        yield chunk;
        continue;
      }
      // One model call's chunks share an id.
      const key = message.id ?? metadata["langgraph_step"];
      if (!streaming || streaming.key !== key) {
        yield* finish();
        streaming = { key, text: new HeldText(), tools: false, last: chunk };
      }
      streaming.last = chunk;
      if (callsTools(message)) streaming.tools = true;

      const incoming = messageText(message);
      const shown = incoming && streaming.text.push(incoming);
      yield shown === incoming ? chunk : [withText(message, shown), metadata];
    }
    // The run ended, so its last AI message is done.
    yield* finish();
  },
};
