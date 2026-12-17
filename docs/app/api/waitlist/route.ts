import { createJsonErrorResponse, createMethodNotAllowedResponse } from "@/lib/api-error";
import { hasAllowedOrigin, hasJsonContentType } from "@/lib/openui-cloud/request";
import { addToWaitlist } from "@/lib/waitlist/store";

/* Public and unauthenticated. It checks that a request came from this site and
   carries a plausible address, then hands off; volume control is left to Tally,
   which does its own spam handling and is the thing actually being protected.

   The origin helper lives under openui-cloud only because that is where it was
   written; it is generic, and its default allowlist is this site's own origin,
   which is exactly what a same-origin form post needs. */

const MAX_BODY_BYTES = 1024;
/* RFC 5321's cap on a forward path. */
const MAX_EMAIL_LENGTH = 254;
const ALLOWED_METHODS = ["POST"] as const;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/* Not a full RFC 5322 parser, and not trying to be. It rejects the obvious
   nonsense so the provider is not called for it; the provider stays the
   authority on whether an address is real. */
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export async function POST(request: Request): Promise<Response> {
  if (!hasAllowedOrigin(request)) {
    return createJsonErrorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Forbidden",
      hint: "Send requests from an allowed openui.com origin.",
    });
  }
  if (!hasJsonContentType(request)) {
    return createJsonErrorResponse({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Expected application/json",
      hint: 'Set the Content-Type header to "application/json" and send a JSON body.',
    });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return createJsonErrorResponse({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Body too large",
      hint: `Keep the JSON payload at or below ${MAX_BODY_BYTES} bytes.`,
    });
  }

  let payload: { email?: unknown };
  try {
    payload = (await request.json()) as { email?: unknown };
  } catch {
    return createJsonErrorResponse({
      status: 400,
      code: "MALFORMED_JSON",
      message: "Malformed JSON",
      hint: 'Send a valid JSON object containing an "email" field, e.g. {"email":"you@example.com"}.',
    });
  }

  if (typeof payload?.email !== "string") {
    return createJsonErrorResponse({
      status: 400,
      code: "MISSING_EMAIL",
      message: "Email is required",
      hint: 'Include a string "email" field in the JSON request body.',
    });
  }
  const email = payload.email.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) {
    return createJsonErrorResponse({
      status: 400,
      code: "INVALID_EMAIL",
      message: "Enter a valid email address.",
      hint: "Provide a syntactically valid email address up to 254 characters.",
    });
  }

  const result = await addToWaitlist(email, request.signal);
  if (result.ok) return json({ ok: true }, 200);

  /* Both remaining outcomes are the server's problem, not the visitor's, and
     neither may be reported as success: a silently dropped signup is invisible
     to the person signing up and to us. */
  if (result.reason === "unconfigured") {
    console.error(
      "[waitlist] TALLY_FORM_ID / TALLY_EMAIL_FIELD are not set; the signup was not stored.",
    );
  }
  return createJsonErrorResponse({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    message: "Could not save that right now. Please try again.",
    hint: "Retry the request shortly; the upstream waitlist store is temporarily unavailable.",
  });
}

function methodNotAllowed(request: Request): Response {
  return createMethodNotAllowedResponse(request.method, ALLOWED_METHODS);
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
