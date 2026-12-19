import type { RouteDefinition } from "eve/channels";
import type { AuthFn } from "eve/channels/auth";
import { defaultEveAuth, eveChannel, type EveChannel } from "eve/channels/eve";

import { appId, ownsThread } from "../../src/lib/openui";
import {
  createEveSessionProof,
  EVE_SESSION_PROOF_HEADER,
  getSessionUserId,
  verifyEveSessionProof,
} from "../../src/lib/session";
import { THREAD_ID_ATTRIBUTE } from "../hooks/openui-history";

/** Header the browser sends with the OpenUI Cloud thread id; see src/eve-chat.ts. */
const THREAD_ID_HEADER = "x-openui-thread-id";
const EVE_SESSION_ID_HEADER = "x-eve-session-id";
const EVE_SESSION_ROUTE_PATH = "/eve/v1/session";
const EVE_SESSION_ROUTE_PATTERN = "/eve/v1/session/:sessionId";

/**
 * Authenticates every Eve HTTP route from the same server-signed `openui_session`
 * cookie used by `/api/frontend-token`. Fails closed when missing or invalid.
 */
const openuiSessionAuth: AuthFn<Request> = (request) => {
  const userId = getSessionUserId(request, appId);
  if (!userId) return null;
  return {
    authenticator: "openui-session",
    principalId: userId,
    principalType: "user",
    subject: userId,
    attributes: {},
  };
};

const baseChannel = eveChannel({
  auth: [openuiSessionAuth],
  // Carry the verified OpenUI Cloud thread id into the session so
  // hooks/openui-history.ts knows which conversation to save the turn to.
  onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    const threadId = ctx.eve.request.headers.get(THREAD_ID_HEADER)?.trim();
    if (!auth || !threadId) return { auth };
    return {
      auth: { ...auth, attributes: { ...auth.attributes, [THREAD_ID_ATTRIBUTE]: threadId } },
    };
  },
});

function wrapRoute(route: RouteDefinition): RouteDefinition {
  if (route.transport === "websocket") return route;

  if (route.method === "POST" && route.path === EVE_SESSION_ROUTE_PATH) {
    return {
      ...route,
      async handler(req, args) {
        const userId = getSessionUserId(req, appId);
        if (!userId) {
          return Response.json({ error: "Unauthorized", ok: false }, { status: 401 });
        }
        const threadId = req.headers.get(THREAD_ID_HEADER)?.trim();
        if (!threadId) {
          return Response.json(
            { error: `${THREAD_ID_HEADER} header is required`, ok: false },
            { status: 400 },
          );
        }
        if (!(await ownsThread(threadId, userId, req.signal))) {
          return Response.json({ error: "Thread not found", ok: false }, { status: 404 });
        }

        const response = await route.handler(req, args);
        if (!response.ok) return response;

        let sessionId = response.headers.get(EVE_SESSION_ID_HEADER)?.trim();
        if (!sessionId) {
          const payload = (await response
            .clone()
            .json()
            .catch(() => null)) as { sessionId?: unknown } | null;
          if (typeof payload?.sessionId === "string" && payload.sessionId.trim()) {
            sessionId = payload.sessionId.trim();
          }
        }
        if (!sessionId) return response;

        const headers = new Headers(response.headers);
        headers.set(EVE_SESSION_PROOF_HEADER, createEveSessionProof(sessionId, userId, appId));
        if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      },
    };
  }

  if (route.path.includes(":sessionId") || route.path.includes(":parentSessionId")) {
    const isContinueRoute = route.method === "POST" && route.path === EVE_SESSION_ROUTE_PATTERN;
    return {
      ...route,
      async handler(req, args) {
        const userId = getSessionUserId(req, appId);
        if (!userId) {
          return Response.json({ error: "Unauthorized", ok: false }, { status: 401 });
        }
        const targetSessionId = args.params.sessionId ?? args.params.parentSessionId;
        if (!targetSessionId) {
          return Response.json({ error: "Session id is required", ok: false }, { status: 400 });
        }
        const proof = req.headers.get(EVE_SESSION_PROOF_HEADER)?.trim();
        if (!verifyEveSessionProof(proof, targetSessionId, userId, appId)) {
          return Response.json({ error: "Forbidden", ok: false }, { status: 403 });
        }
        if (isContinueRoute) {
          const threadId = req.headers.get(THREAD_ID_HEADER)?.trim();
          if (!threadId) {
            return Response.json(
              { error: `${THREAD_ID_HEADER} header is required`, ok: false },
              { status: 400 },
            );
          }
          if (!(await ownsThread(threadId, userId, req.signal))) {
            return Response.json({ error: "Thread not found", ok: false }, { status: 404 });
          }
        }
        return route.handler(req, args);
      },
    };
  }

  return route;
}

/**
 * Eve's built-in HTTP channel (`/eve/v1/session*`), hardened with:
 * - Fail-closed `AuthFn` authenticating every request from the signed `openui_session` cookie.
 * - Cloud thread ownership (`userId` + `APP_ID`) checks before session create/continue.
 * - Stateless HMAC session ownership proofs (`x-openui-eve-session-proof`) binding each Eve
 *   session id to its creator's verified `userId` and `APP_ID` across continue, stream, and
 *   control routes.
 */
const channel: EveChannel = {
  ...baseChannel,
  routes: baseChannel.routes.map(wrapRoute),
};

export default channel;
