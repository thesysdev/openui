"use client";

import type { AssistantMessage, Message } from "@openuidev/react-headless";
import { useThread } from "@openuidev/react-headless";
import type { ActionEvent, Library } from "@openuidev/react-lang";
import { buildMessage, BuiltinActionType, parseMessage, Renderer } from "@openuidev/react-lang";
import { useCallback, useMemo } from "react";
import { mockAnimalPopulation, mockIllustrate } from "../lib/tools";
import { library } from "../library";

// ---------------------------------------------------------------------------
// The one integration point this cookbook demonstrates.
//
// A Query() in the generated program is resolved by the renderer's
// `toolProvider`: a host-side map from tool name to an async function. The
// stock GenUIAssistantMessage does not accept that prop — only the cloud
// artifact path wires tools up — so a self-hosted app supplies its own
// AssistantMessage component. Everything else below mirrors the stock
// component: read the message, decide whether this one is streaming, render.
//
// Upstream, this file is the argument for forwarding `toolProvider` through
// AgentInterface's `components.AssistantMessage` so apps don't reimplement it.
// ---------------------------------------------------------------------------

/** Id of the live assistant message in the thread, matching the stock helper. */
function getLastAssistantMessageId(messages: Message[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const role = messages[i]?.role;
    if (role === "assistant") return messages[i]!.id;
    if (role === "user") return null;
  }
  return null;
}

/** Mirrors the stock readMessage(): parse, and split off persisted form state. */
function readMessage(raw: string, streaming: boolean) {
  const parsed = parseMessage(raw, { streaming });
  if (raw.includes("]]>openui:")) return parsed;
  let content = parsed.content;
  let context: unknown = null;
  const contextMatch = content.match(/<context>([\s\S]*)<\/context>\s*$/);
  if (contextMatch) {
    content = content.slice(0, contextMatch.index).trimEnd();
    try {
      context = JSON.parse(contextMatch[1]!);
    } catch {
      // Not JSON: keep the raw text, like parseMessage.
    }
  }
  content = content.match(/^<content[^>]*>([\s\S]*)<\/content>\s*$/)?.[1] ?? content;
  return { ...parsed, content, context };
}

export function IllustrationAssistantMessage({
  message,
  isStreaming: streaming,
}: {
  message: AssistantMessage;
  isStreaming: boolean;
}) {
  const messages = useThread((s) => s.messages);
  const isRunning = useThread((s) => s.isRunning);
  const processMessage = useThread((s) => s.processMessage);
  const updateMessage = useThread((s) => s.updateMessage);

  const lastAssistantId = useMemo(() => getLastAssistantMessageId(messages), [messages]);
  const isStreaming = isRunning && lastAssistantId === message.id;

  const { content, context, attributes } = useMemo(
    () =>
      message.content
        ? readMessage(message.content, isStreaming)
        : { content: null, context: null, attributes: {} },
    [message.content, isStreaming],
  );

  const initialState = useMemo(() => {
    if (Array.isArray(context) && typeof context[0] === "object") return context[0];
    if (context && typeof context === "object" && !Array.isArray(context)) return context;
    return undefined;
  }, [context]);

  // Keep form state on the message, so a re-render or reload restores it.
  const handleStateUpdate = useCallback(
    (state: Record<string, unknown>) => {
      const hasState = Object.keys(state).length > 0;
      updateMessage({
        ...message,
        content: buildMessage({
          content: content ?? "",
          attributes,
          context: hasState ? [state] : undefined,
        }),
      });
    },
    [updateMessage, message, content, attributes],
  );

  const handleAction = useCallback(
    (event: ActionEvent) => {
      // Chat actions send their label back as the next user turn, as stock does.
      if (event.type === BuiltinActionType.ContinueConversation)
        processMessage({ role: "user", content: event.humanFriendlyMessage });
    },
    [processMessage],
  );

  return (
    <div className="openui-assistant-message">
      {content && (
        <Renderer
          response={content}
          library={library as unknown as Library}
          isStreaming={isStreaming}
          onAction={handleAction}
          onStateUpdate={handleStateUpdate}
          initialState={initialState}
          toolProvider={{ illustrate: mockIllustrate, animalPopulation: mockAnimalPopulation }}
          onError={(errors) => {
            if (errors.length) console.error("[openui]", JSON.stringify(errors).slice(0, 800));
          }}
        />
      )}
    </div>
  );
}
