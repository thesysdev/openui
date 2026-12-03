import { createAutofix, type AutofixHelpers } from "../autofix/create-autofix";
import type { CreateAutofixParams } from "../autofix/types";
import type { CloudApi } from "../core/http";
import { langGraphStreamAdapter, type LangGraphMessageChunk } from "./adapter";
import { repairMessagesOf, type LangGraphMessage } from "./messages";

/**
 * Autofix for LangGraph replies and `streamMode: "messages"` streams. `messages` takes LangChain
 * messages, or the plain ones `openui.langgraph.conversations` returns.
 */
export type LangGraphAutofix = AutofixHelpers<LangGraphMessageChunk, LangGraphMessage>;

export function langGraphAutofix(api: CloudApi, params: CreateAutofixParams): LangGraphAutofix {
  const { fix, stream } = createAutofix(api, params, langGraphStreamAdapter);
  return {
    fix: ({ messages, ...input }) =>
      fix({ ...input, messages: messages && repairMessagesOf(messages) }),
    stream: ({ messages, ...input }) =>
      stream({ ...input, messages: messages && repairMessagesOf(messages) }),
  };
}
