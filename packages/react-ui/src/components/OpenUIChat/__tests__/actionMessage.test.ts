import { BuiltinActionType, parseMessage, type ActionEvent } from "@openuidev/react-lang";
import { afterEach, expect, it, vi } from "vitest";
import { buildActionUserMessage, runChatAction } from "../utils/actionMessage";

afterEach(() => {
  vi.unstubAllGlobals();
});

const contextOf = (params: Record<string, unknown>, formState?: Record<string, unknown>) =>
  parseMessage(
    buildActionUserMessage({
      type: BuiltinActionType.ContinueConversation,
      humanFriendlyMessage: "Save",
      params,
      formState,
    }),
  ).context;

it("adds the @ToAssistant context as the third element, holding the form slot", () => {
  expect(contextOf({ context: 0 })).toEqual(["User clicked: Save", {}, 0]);
  expect(contextOf({}, { $a: 1 })).toEqual(["User clicked: Save", { $a: 1 }]);
});

it("sends continue_conversation itself and hands a custom action to onAction", () => {
  const send = vi.fn();
  const onAction = vi.fn();
  const event = (type: string): ActionEvent => ({ type, params: {}, humanFriendlyMessage: "Go" });
  runChatAction(event(BuiltinActionType.ContinueConversation), send, onAction);
  runChatAction(event("CopyToClipboard"), send, onAction);
  expect(send).toHaveBeenCalledTimes(1);
  expect(onAction.mock.calls.map(([e]) => e.type)).toEqual(["CopyToClipboard"]);
});

it("opens safe @OpenUrl links via safeOpenUrl with noopener,noreferrer", () => {
  const open = vi.fn();
  vi.stubGlobal("window", { open });
  const send = vi.fn();
  const onAction = vi.fn();

  runChatAction(
    {
      type: BuiltinActionType.OpenUrl,
      params: { url: "  https://example.com/docs  " },
      humanFriendlyMessage: "",
    },
    send,
    onAction,
  );
  runChatAction(
    {
      type: BuiltinActionType.OpenUrl,
      params: { url: "/relative/path" },
      humanFriendlyMessage: "",
    },
    send,
    onAction,
  );

  expect(open).toHaveBeenNthCalledWith(
    1,
    "https://example.com/docs",
    "_blank",
    "noopener,noreferrer",
  );
  expect(open).toHaveBeenNthCalledWith(2, "/relative/path", "_blank", "noopener,noreferrer");
  expect(send).not.toHaveBeenCalled();
  expect(onAction).not.toHaveBeenCalled();
});

it.each([
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "java\tscript:alert(1)",
  "java\nscript:alert(1)",
  "  javascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "",
  "   ",
])("blocks unsafe or empty @OpenUrl target %j", (url) => {
  const open = vi.fn();
  vi.stubGlobal("window", { open });
  const send = vi.fn();
  const onAction = vi.fn();

  runChatAction(
    {
      type: BuiltinActionType.OpenUrl,
      params: { url },
      humanFriendlyMessage: "",
    },
    send,
    onAction,
  );

  expect(open).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(onAction).not.toHaveBeenCalled();
});

it("ignores non-string @OpenUrl params and handles SSR safely", () => {
  const open = vi.fn();
  vi.stubGlobal("window", { open });
  const send = vi.fn();
  const onAction = vi.fn();

  runChatAction(
    {
      type: BuiltinActionType.OpenUrl,
      params: { url: 123 as unknown },
      humanFriendlyMessage: "",
    },
    send,
    onAction,
  );
  expect(open).not.toHaveBeenCalled();

  vi.stubGlobal("window", undefined);
  expect(() =>
    runChatAction(
      {
        type: BuiltinActionType.OpenUrl,
        params: { url: "https://example.com" },
        humanFriendlyMessage: "",
      },
      send,
      onAction,
    ),
  ).not.toThrow();
  expect(send).not.toHaveBeenCalled();
  expect(onAction).not.toHaveBeenCalled();
});
