import { jsonSchema, tool, type ToolSet } from "ai";
import { dataTools } from "./data";

const MAX_ROWS = 200;

/** Caps a result's rows, since the chat resends every tool result with each message. */
function capRows(result: unknown) {
  const rows = (result as { rows?: unknown[] } | null)?.rows;
  if (!Array.isArray(rows) || rows.length <= MAX_ROWS) return result;
  return {
    ...(result as object),
    rows: rows.slice(0, MAX_ROWS),
    note: `The first ${MAX_ROWS} of ${rows.length} rows. Narrow the request to see the others; a dashboard gets them all.`,
  };
}

/** The dashboards' data tools, as AI SDK tools for the chat. */
export const chatDataTools = (userId: string, signal: AbortSignal): ToolSet =>
  Object.fromEntries(
    Object.entries(dataTools).map(([name, { description, parameters, execute }]) => [
      name,
      tool({
        description,
        inputSchema: jsonSchema<Record<string, unknown>>(parameters ?? { type: "object" }),
        execute: async (args) => capRows(await execute(args, { userId }, { signal })),
      }),
    ]),
  );
