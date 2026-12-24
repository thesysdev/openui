import { appId, openui } from "@/lib/openui";
import { resolveOrCreateSession } from "@/lib/session";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Mints the short-lived fct_ token the browser uses for the storage plane.
 * The token binds its scope: storage calls are locked to its user_id/app_id.
 * Each browser session gets an isolated opaque user_id stored in a server-signed
 * HttpOnly cookie (never taken from the request body). Replace resolveOrCreateSession
 * with your own auth session when adding sign-in.
 */
export async function POST(request: Request) {
  try {
    const { userId, setCookie } = resolveOrCreateSession(request, appId);
    const { token, expires_at } = await openui.createFrontendToken({ userId });
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (setCookie) headers.set("Set-Cookie", setCookie);
    return NextResponse.json({ token, expires_at }, { headers });
  } catch (error) {
    // A missing THESYS_API_KEY has no status: let it surface as is.
    const status = (error as { status?: number }).status;
    if (status === undefined) throw error;
    console.error("[frontend-token] mint failed:", status, (error as Error).message);
    return NextResponse.json(
      { error: { message: (error as Error).message } },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
