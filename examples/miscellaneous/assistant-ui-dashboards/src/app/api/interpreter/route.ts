import { OpenUIApiError, ToolExecutionError } from "@openuidev/server";
import { dashboards, userId } from "../../../lib/openui";

export const runtime = "nodejs";

// Runs a dashboard's Query() calls for the browser: a data tool by name, or a script the
// dashboard was generated with, which OpenUI Cloud runs and which calls the same data tools.
// The data stays on this server; only the dashboard's results reach the browser.
export async function POST(request: Request) {
  try {
    // The signed-in user: your tools get it, and generated scripts run only for the dashboard's owner.
    const result = await dashboards.interpreter.execute(
      await request.json(),
      { userId: userId() },
      // A chart loads with two requests at once, and a market call with one, each with a
      // 10-second timeout; the slowest we measured took about 3 seconds. This sits above the tool's own limit, so a slow chart
      // fails with its own message.
      { signal: request.signal, timeoutMs: 15_000 },
    );
    return Response.json({ result });
  } catch (error) {
    const known = error instanceof ToolExecutionError || error instanceof OpenUIApiError;
    return Response.json(
      {
        error: {
          code: known ? error.code : "internal_error",
          message: error instanceof Error ? error.message : String(error),
        },
      },
      { status: known ? (error.status ?? 500) : 500 },
    );
  }
}
