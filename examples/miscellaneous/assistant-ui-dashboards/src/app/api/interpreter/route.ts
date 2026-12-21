import { OpenUIApiError, ToolExecutionError } from "@openuidev/server";
import { dashboards, userId } from "../../../lib/openui";

export const runtime = "nodejs";

// Runs a dashboard's Query() calls: a data tool, or a generated script that calls them.
// The data stays on this server; only results reach the browser.
export async function POST(request: Request) {
  try {
    // The signed-in user: your tools get it, and generated scripts run only for the dashboard's owner.
    const result = await dashboards.interpreter.execute(
      await request.json(),
      { userId: userId() },
      // Above the tools' own 10s timeouts, so a slow source fails with its own message.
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
