import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "openui_session";
export const EVE_SESSION_PROOF_HEADER = "x-openui-eve-session-proof";

const SESSION_COOKIE_VERSION = "v1";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const SESSION_USER_ID_RE = /^sess_[a-f0-9]{32}$/;
const SIGNATURE_RE = /^[A-Za-z0-9_-]{43}$/;

function configuredAppId(): string | undefined {
  return process.env.APP_ID?.trim() || undefined;
}

function getScopedSigningKey(purpose: string, appId = configuredAppId()): Buffer {
  const secret = process.env.SESSION_SECRET?.trim() || process.env.THESYS_API_KEY?.trim();
  if (!secret) {
    throw new Error("Missing SESSION_SECRET or THESYS_API_KEY for session signing");
  }
  // Domain-separate by purpose and APP_ID so cookies and route proofs cannot be
  // confused with each other or cross app boundaries on a shared THESYS_API_KEY.
  return createHmac("sha256", secret)
    .update(`openui-cloud:${purpose}:${SESSION_COOKIE_VERSION}\0${appId ?? ""}`)
    .digest();
}

function signPayload(purpose: string, payload: string, appId = configuredAppId()): string {
  return createHmac("sha256", getScopedSigningKey(purpose, appId))
    .update(payload)
    .digest("base64url");
}

function signaturesEqual(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export function createSessionUserId(): string {
  return `sess_${randomBytes(16).toString("hex")}`;
}

export function signSessionUserId(userId: string, appId = configuredAppId()): string {
  if (!SESSION_USER_ID_RE.test(userId)) {
    throw new Error("Invalid session user id format");
  }
  const payload = `${SESSION_COOKIE_VERSION}.${userId}`;
  return `${payload}.${signPayload("session", payload, appId)}`;
}

export function verifySessionToken(
  token: string | null | undefined,
  appId = configuredAppId(),
): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [version, userId, signature] = parts;
  if (
    version !== SESSION_COOKIE_VERSION ||
    !userId ||
    !signature ||
    !SESSION_USER_ID_RE.test(userId) ||
    !SIGNATURE_RE.test(signature)
  ) {
    return null;
  }

  const expected = signPayload("session", `${version}.${userId}`, appId);
  if (!signaturesEqual(signature, expected)) {
    return null;
  }
  return userId;
}

/**
 * Signs a stateless ownership proof binding an Eve runtime session id to the
 * verified browser session userId and appId under a dedicated HMAC purpose.
 */
export function createEveSessionProof(
  eveSessionId: string,
  userId: string,
  appId = configuredAppId(),
): string {
  const trimmedSessionId = eveSessionId.trim();
  if (!trimmedSessionId || trimmedSessionId.includes("\0")) {
    throw new Error("Invalid Eve session id");
  }
  if (!SESSION_USER_ID_RE.test(userId)) {
    throw new Error("Invalid session user id format");
  }
  const signature = signPayload(
    "eve-session-owner",
    `${SESSION_COOKIE_VERSION}\0${userId}\0${trimmedSessionId}`,
    appId,
  );
  return `${SESSION_COOKIE_VERSION}.${signature}`;
}

/** Verifies that `proof` binds `eveSessionId` to the caller's verified `userId` and `appId`. */
export function verifyEveSessionProof(
  proof: string | null | undefined,
  eveSessionId: string,
  userId: string,
  appId = configuredAppId(),
): boolean {
  const trimmedSessionId = eveSessionId.trim();
  if (!proof || !trimmedSessionId || trimmedSessionId.includes("\0")) return false;
  if (!SESSION_USER_ID_RE.test(userId)) return false;

  const parts = proof.split(".");
  if (parts.length !== 2) return false;
  const [version, signature] = parts;
  if (version !== SESSION_COOKIE_VERSION || !signature || !SIGNATURE_RE.test(signature)) {
    return false;
  }

  const expected = signPayload(
    "eve-session-owner",
    `${SESSION_COOKIE_VERSION}\0${userId}\0${trimmedSessionId}`,
    appId,
  );
  return signaturesEqual(signature, expected);
}

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return null;
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    const first = forwardedProto.split(",")[0]?.trim().toLowerCase();
    if (first === "https") return true;
    if (first === "http") return false;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function serializeSessionCookie(token: string, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/** Reads and verifies the server-signed browser session identity from the request cookie. */
export function getSessionUserId(request: Request, appId = configuredAppId()): string | null {
  const raw = readCookie(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!raw) return null;
  return verifySessionToken(raw, appId);
}

/**
 * Resolves the verified browser session identity, or mints a fresh opaque per-browser identity
 * along with its signed `Set-Cookie` header when no valid session cookie is present.
 */
export function resolveOrCreateSession(
  request: Request,
  appId = configuredAppId(),
): { userId: string; setCookie?: string } {
  const existing = getSessionUserId(request, appId);
  if (existing) return { userId: existing };

  const userId = createSessionUserId();
  const token = signSessionUserId(userId, appId);
  return {
    userId,
    setCookie: serializeSessionCookie(token, isSecureRequest(request)),
  };
}
