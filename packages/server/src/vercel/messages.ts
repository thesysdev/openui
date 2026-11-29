import type { AssistantContent, ModelMessage, ToolCallPart, ToolResultPart, UserContent } from "ai";
import type {
  EasyInputMessage,
  ResponseFunctionToolCall,
  ResponseInputItem,
  ResponseInputMessageContentList,
} from "openai/resources/responses/responses";
import {
  argsOf,
  ConversationItemAdapter,
  pairedCallIds,
  textOf,
  toolOutputText,
} from "../conversations/adapter";
import type { ConversationContentPart, ConversationItem } from "../conversations/types";
import { isRecord } from "../core/guards";

// Only ai's types are imported, so the root entry never loads the ai package.

/** An image's https or data URL. Raw bytes and provider uploads aren't stored. */
function imageUrlOf(data: unknown): string | undefined {
  const url = isRecord(data) && data["type"] === "url" ? data["url"] : data;
  const href = url instanceof URL ? url.href : url;
  return typeof href === "string" && /^(https?|data):/i.test(href) ? href : undefined;
}

/** A user message's text and images as input parts. */
function inputPartsOf(content: UserContent): ResponseInputMessageContentList {
  if (typeof content === "string") return content ? [{ type: "input_text", text: content }] : [];
  const parts: ResponseInputMessageContentList = [];
  for (const part of content) {
    if (part.type === "text") {
      if (part.text) parts.push({ type: "input_text", text: part.text });
      continue;
    }
    const url =
      part.type === "image"
        ? imageUrlOf(part.image)
        : part.mediaType.startsWith("image")
          ? imageUrlOf(part.data)
          : undefined;
    if (url) parts.push({ type: "input_image", image_url: url, detail: "auto" });
  }
  return parts;
}

/** A stored user message as model content: text, or parts when it has an image. */
function userContentOf(content: string | ConversationContentPart[]): UserContent {
  if (typeof content === "string") return content;
  if (!content.some((part) => part.type === "input_image")) return content.map(textOf).join("");
  return content.flatMap((part): Exclude<UserContent, string> => {
    if (part.type === "input_image" && typeof part["image_url"] === "string") {
      // `image/*`: any image. A data URL's own type wins.
      return [{ type: "file", mediaType: "image/*", data: part["image_url"] }];
    }
    return textOf(part) ? [{ type: "text", text: textOf(part) }] : [];
  });
}

function assistantTextOf(content: AssistantContent): string {
  if (typeof content === "string") return content;
  return content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/** A tool result's output as the text a model is sent. */
function resultTextOf(output: ToolResultPart["output"]): string {
  switch (output.type) {
    case "text":
    case "error-text":
      return output.value;
    case "execution-denied":
      return output.reason ?? "Tool execution denied.";
    case "content":
      return output.value.map((part) => (part.type === "text" ? part.text : "")).join("");
    default:
      return JSON.stringify(output.value);
  }
}

/** AI SDK model messages to conversation items and back. */
export class ModelMessagesAdapter extends ConversationItemAdapter<ModelMessage> {
  /**
   * Model messages as Conversations API items. Pass only the new turn. Skips system messages,
   * tools the provider ran, and tool calls or results without their pair.
   */
  toItems(messages: readonly ModelMessage[]): ResponseInputItem[] {
    // A stopped run leaves calls without results, and model APIs reject either one alone.
    const calls = new Set<string>();
    const results = new Set<string>();
    for (const message of messages) {
      if (message.role === "assistant" && typeof message.content !== "string") {
        for (const part of message.content) {
          if (part.type === "tool-call" && !part.providerExecuted) calls.add(part.toolCallId);
        }
      } else if (message.role === "tool") {
        for (const part of message.content) {
          if (part.type === "tool-result") results.add(part.toolCallId);
        }
      }
    }
    const paired = new Set([...calls].filter((id) => results.has(id)));

    const items: ResponseInputItem[] = [];
    for (const message of messages) {
      if (message.role === "user") {
        const content = inputPartsOf(message.content);
        if (content.length > 0) {
          items.push({ type: "message", role: "user", content } satisfies EasyInputMessage);
        }
      } else if (message.role === "assistant") {
        const text = assistantTextOf(message.content);
        if (text) {
          items.push({
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text }],
          } as ResponseInputItem);
        }
        if (typeof message.content === "string") continue;
        for (const part of message.content) {
          if (part.type !== "tool-call" || !paired.has(part.toolCallId)) continue;
          items.push({
            type: "function_call",
            call_id: part.toolCallId,
            name: part.toolName,
            arguments:
              typeof part.input === "string" ? part.input : JSON.stringify(part.input ?? {}),
          } satisfies ResponseFunctionToolCall);
        }
      } else if (message.role === "tool") {
        for (const part of message.content) {
          if (part.type !== "tool-result" || !paired.has(part.toolCallId)) continue;
          items.push({
            type: "function_call_output",
            call_id: part.toolCallId,
            output: resultTextOf(part.output) || "{}",
          } satisfies ResponseInputItem.FunctionCallOutput);
        }
      }
    }
    return items;
  }

  /**
   * Stored items as model messages for `streamText` or `generateText`. Keeps a tool call only
   * with its result; skips other types, such as `reasoning`.
   */
  fromItems(items: readonly ConversationItem[]): ModelMessage[] {
    const paired = pairedCallIds(items);
    const toolNames = new Map<string, string>();
    const messages: ModelMessage[] = [];
    for (const item of items) {
      if (item.type === "message" && item.role === "user") {
        const content = userContentOf(item.content);
        if (content.length > 0) messages.push({ role: "user", content });
      } else if (item.type === "message" && item.role === "assistant") {
        const text =
          typeof item.content === "string" ? item.content : item.content.map(textOf).join("");
        if (text) messages.push({ role: "assistant", content: [{ type: "text", text }] });
      } else if (item.type === "function_call" && paired.has(item.call_id)) {
        toolNames.set(item.call_id, item.name);
        const call: ToolCallPart = {
          type: "tool-call",
          toolCallId: item.call_id,
          toolName: item.name,
          input: argsOf(item.arguments),
        };
        // A reply's text and its tool calls are one assistant message.
        const last = messages.at(-1);
        if (last?.role === "assistant" && Array.isArray(last.content)) last.content.push(call);
        else messages.push({ role: "assistant", content: [call] });
      } else if (item.type === "function_call_output" && paired.has(item.call_id)) {
        const result: ToolResultPart = {
          type: "tool-result",
          toolCallId: item.call_id,
          toolName: toolNames.get(item.call_id) ?? item.name ?? "",
          output: { type: "text", value: toolOutputText(item.output) },
        };
        // One step's results are one tool message.
        const last = messages.at(-1);
        if (last?.role === "tool") last.content.push(result);
        else messages.push({ role: "tool", content: [result] });
      }
    }
    return messages;
  }
}

/** Converts AI SDK model messages to conversation items and back. */
export const modelMessagesAdapter = new ModelMessagesAdapter();
