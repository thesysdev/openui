import type { ParseResult } from "@openuidev/lang-core";
import { isRecord } from "../core/guards";
import type { AutofixDiagnostic, AutofixResult, BaseAutofixInput } from "./types";
import { AutofixError } from "./types";

// Errors that need a fix. Warnings don't: the program still renders.
export function errorsOf({ root, rootExpression, meta }: ParseResult): AutofixDiagnostic[] {
  return [
    ...meta.errors.filter((error) => error.severity !== "warning"),
    ...meta.unresolved.map((name) => ({
      code: "unresolved",
      statementId: name,
      message: `Reference "${name}" is not defined`,
    })),
    ...meta.orphaned.map((name) => ({
      code: "orphaned",
      statementId: name,
      message: `Statement "${name}" is not reachable from root`,
    })),
    ...(meta.incomplete ? [{ code: "incomplete", message: "Generation ends mid-statement" }] : []),
    ...(root === null && !rootExpression
      ? [{ code: "missing-root", message: "No root element" }]
      : []),
  ];
}

function readDiagnostics(value: unknown): AutofixDiagnostic[] {
  if (!Array.isArray(value))
    throw new AutofixError("Malformed Autofix diagnostics", "invalid_response");
  return value.map((entry: unknown) => {
    if (
      !isRecord(entry) ||
      typeof entry["code"] !== "string" ||
      typeof entry["message"] !== "string"
    ) {
      throw new AutofixError("Malformed Autofix diagnostic", "invalid_response");
    }
    return {
      code: entry["code"],
      message: entry["message"],
      ...(typeof entry["component"] === "string" && { component: entry["component"] }),
      ...(typeof entry["path"] === "string" && { path: entry["path"] }),
      ...(typeof entry["statementId"] === "string" && { statementId: entry["statementId"] }),
    };
  });
}

// Read the API response into the package's result shape without reparsing the program.
export function readCompletion(body: unknown): Omit<AutofixResult, "original"> {
  if (!isRecord(body) || !isRecord(body["fix_summary"])) {
    throw new AutofixError("Missing Autofix summary", "invalid_response");
  }
  const summary = body["fix_summary"];
  const status = summary["status"];
  if (status !== "fixed" && status !== "already_valid" && status !== "fix_failed") {
    throw new AutofixError("Unknown Autofix status", "invalid_response");
  }
  const choices = body["choices"];
  const choice: unknown = Array.isArray(choices) ? choices[0] : undefined;
  const message = isRecord(choice) ? choice["message"] : undefined;
  const content = isRecord(message) ? message["content"] : undefined;
  if (
    (status === "fix_failed" && content !== null) ||
    (status !== "fix_failed" && typeof content !== "string")
  ) {
    throw new AutofixError("Malformed Autofix content", "invalid_response");
  }
  return {
    status,
    content: content as string | null,
    fixedErrors: readDiagnostics(summary["fixed_errors"]),
    unfixedErrors: readDiagnostics(summary["unfixed_errors"]),
  };
}

/** Keep recent text context within the endpoint's limit of 20 messages and 8,000 characters. */
export function repairContext(messages: NonNullable<BaseAutofixInput["messages"]>) {
  const context: { role: "user" | "assistant" | "system" | "developer"; content: string }[] = [];
  let remaining = 8_000;
  for (let i = messages.length - 1; i >= 0 && context.length < 20 && remaining > 0; i--) {
    const message = messages[i]!;
    if (!["user", "assistant", "system", "developer"].includes(message.role)) continue;
    const text =
      typeof message.content === "string"
        ? message.content
        : (message.content ?? []).map((part) => (part.type === "text" ? part.text : "")).join("\n");
    if (!text) continue;
    const content = text.slice(-remaining);
    context.unshift({ role: message.role as (typeof context)[number]["role"], content });
    remaining -= content.length;
  }
  return context;
}

const OPENUI_FENCE = /```openui(?:-lang)?\s*\n/;
const ROOT_ASSIGN = /(^|\n)\s*root\s*=/;
const CONTENT_OPEN = "]]>openui:content";
const CONTENT_END = "]]>openui:end";
const FENCE_CLOSE = "```";
const FENCE_CLOSE_WITH_END = "```\n]]>openui:end";

/** UI output: a Cloud content marker, a fenced ```openui block, or an unfenced `root =` program. */
export function isUIOutput(text: string): boolean {
  return text.includes(CONTENT_OPEN) || text.search(OPENUI_FENCE) >= 0 || ROOT_ASSIGN.test(text);
}

/** Split a closed OpenUI block from its closer (```, or ``` plus ]]>openui:end). */
export function splitClosedFence(text: string): { body: string; closing: string } | null {
  const fence = text.search(OPENUI_FENCE);
  const content = text.indexOf(CONTENT_OPEN);
  const open = fence >= 0 ? fence : content;
  if (open < 0) return null;
  const afterOpenNl = text.indexOf("\n", open);
  if (afterOpenNl < 0) return null;
  const from = afterOpenNl + 1;
  // Prefer the Cloud closer so a later repair stays inside ]]>openui:content … end.
  if (content >= 0) {
    const closeWithEnd = text.indexOf(FENCE_CLOSE_WITH_END, from);
    if (closeWithEnd >= 0)
      return { body: text.slice(0, closeWithEnd), closing: text.slice(closeWithEnd) };
    const closeEnd = text.indexOf(CONTENT_END, from);
    if (closeEnd >= 0) return { body: text.slice(0, closeEnd), closing: text.slice(closeEnd) };
    // Fence is open but ]]>openui:end has not arrived; hold a bare ``` if present.
    if (fence < 0) return null;
  }
  const close = text.indexOf(FENCE_CLOSE, from);
  if (close < 0) return null;
  return { body: text.slice(0, close), closing: text.slice(close) };
}

/**
 * How much of streamed text can be shown: all of it, except a closed UI block's closer and what
 * follows, or, in an open block, a trailing start of its closer (a "``" the next delta may finish).
 */
export function showableLength(text: string): number {
  const split = splitClosedFence(text);
  if (split) return split.body.length;
  const content = text.includes(CONTENT_OPEN);
  if (!content && text.search(OPENUI_FENCE) < 0) return text.length;
  const closers = content ? [FENCE_CLOSE_WITH_END, CONTENT_END] : [FENCE_CLOSE];
  for (let n = Math.min(text.length, FENCE_CLOSE_WITH_END.length); n > 0; n--) {
    if (closers.some((closer) => closer.startsWith(text.slice(-n)))) return text.length - n;
  }
  return text.length;
}

/** Inner OpenUI program, without a wrapping markdown fence or Cloud markers. */
export function unwrapOpenUIFence(text: string): string {
  const fence = text.search(OPENUI_FENCE);
  if (fence >= 0) {
    const start = text.indexOf("\n", fence) + 1;
    const close = text.indexOf("```", start);
    return (close < 0 ? text.slice(start) : text.slice(start, close)).trim();
  }
  const content = text.indexOf(CONTENT_OPEN);
  if (content < 0) return text;
  const start = text.indexOf("\n", content) + 1;
  const close = text.indexOf(CONTENT_END, start);
  return (close < 0 ? text.slice(start) : text.slice(start, close)).trim();
}
