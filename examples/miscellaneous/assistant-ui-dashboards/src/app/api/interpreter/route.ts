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
      // The slowest run we measured is GitHub's commit stats while GitHub computes them (about
      // 7 seconds of retries). This sits a little above that, and above each source's own
      // 10-second timeout, so a slow source fails with its own message.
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
