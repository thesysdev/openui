import { BuiltinActionType, buildMessage, type ActionEvent } from "@openuidev/svelte-lang";

/** ContinueConversation sends a user turn with the form state as context; OpenUrl opens a new tab. */
export function runAction(event: ActionEvent, send: (text: string) => void) {
  if (event.type === BuiltinActionType.ContinueConversation) {
    const context: unknown[] = [`User clicked: ${event.humanFriendlyMessage}`];
    const actionContext = event.params?.["context"];
    if (event.formState || actionContext !== undefined) context.push(event.formState ?? {});
    if (actionContext !== undefined) context.push(actionContext);
    send(buildMessage({ content: event.humanFriendlyMessage, context }));
  } else if (event.type === BuiltinActionType.OpenUrl) {
    const url = event.params?.["url"];
    if (typeof url === "string" && url) window.open(url, "_blank", "noopener,noreferrer");
  }
}
