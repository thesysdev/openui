import { OpenUIApiError } from "@openuidev/server";
import { openui, userId } from "../../../lib/openui";

export const runtime = "nodejs";

// A short-lived token for one user, so the browser reaches OpenUI Cloud without the API key.
export async function POST(request: Request) {
  try {
    const token = await openui.createFrontendToken(
      { userId: userId() },
      { signal: request.signal },
    );
    return Response.json(token, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = error instanceof OpenUIApiError ? (error.status ?? 500) : 500;
    return Response.json({ error: "OpenUI Cloud could not create a frontend token." }, { status });
  }
}
