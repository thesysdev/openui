import { type ActionEvent, BuiltinActionType, buildMessage } from "@openuidev/angular-lang";

/** ContinueConversation sends a user turn carrying the form state; OpenUrl opens a new tab. */
export function runChatAction(event: ActionEvent, send: (text: string) => void): void {
  if (event.type === BuiltinActionType.ContinueConversation) {
    const context: unknown[] = [
      `User clicked: ${event.humanFriendlyMessage}`,
      event.formState ?? {},
    ];
    if (event.params?.["context"] !== undefined) context.push(event.params["context"]);
    send(buildMessage({ content: event.humanFriendlyMessage, context }));
  } else if (event.type === BuiltinActionType.OpenUrl) {
    const url = event.params?.["url"];
    if (typeof url === "string") window.open(url, "_blank", "noopener,noreferrer");
  }
}
