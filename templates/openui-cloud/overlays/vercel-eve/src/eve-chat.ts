import { eveAdapter, type ChatLLM, type Message } from "@openuidev/react-ui";
import type { ClientSessionState } from "eve/client";

// Eve's native HTTP session protocol (same-origin, proxied by `withEve`):
//   POST /eve/v1/session            -> create a session
//   POST /eve/v1/session/:id        -> deliver a follow-up turn
//   GET  /eve/v1/session/:id/stream -> resumable NDJSON event feed
// `eveAdapter` (from @openuidev/react-headless, re-exported by react-ui)
// translates the NDJSON feed into the AG-UI events OpenUI renders.
const EVE_PREFIX = "/eve/v1";
const SESSION_ID_HEADER = "x-eve-session-id";
const SESSION_PROOF_HEADER = "x-openui-eve-session-proof";

/** Per-thread cursor. Kept local — Eve 0.18+ renamed/narrowed `SessionState`. */
type EveSessionCursor = {
  sessionId?: string;
  sessionProof?: string;
  streamIndex: number;
  continuationToken?: string;
};

interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type SessionState = Omit<ClientSessionState, "sessionId"> & { sessionId?: string };

function messageText(message: Pick<Message, "content">): string {
  const content = message.content as unknown;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === "object" && "text" in part ? String(part.text ?? "") : "",
      )
      .join("\n");
  }
  return "";
}

function latestUserText(messages: Message[]): string {
  const user = [...messages].reverse().find((m) => m.role === "user");
  return user ? messageText(user).trim() : "";
}

const sessionKey = (threadId: string) => `eve-openui:session:${threadId}`;

function getClientStorage(): KVStorage {
  if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function loadSession(storage: KVStorage, threadId: string): EveSessionCursor {
  try {
    const raw = storage.getItem(sessionKey(threadId));
    if (raw) return JSON.parse(raw) as EveSessionCursor;
  } catch {
    // fall through to a fresh cursor
  }
  return { streamIndex: 0 };
}

function saveSession(storage: KVStorage, threadId: string, state: EveSessionCursor): void {
  storage.setItem(sessionKey(threadId), JSON.stringify(state));
}

/**
 * Client-side ChatLLM for Eve. Conversation history lives in OpenUI Cloud;
 * this adapter only maps the current turn onto Eve's session protocol and
 * keeps the per-thread Eve cursor in localStorage. Stream translation is
 * `eveAdapter`'s job; its `onEvent` hook advances the cursor so an
 * interrupted or waiting session resumes from `?startIndex=`.
 */
export function createEveLLM(storage: KVStorage = getClientStorage()): ChatLLM {
  // Cursor for the run in flight. OpenUI finishes consuming one send() stream
  // before starting the next, so a single slot is enough.
  let active: { threadId: string; state: EveSessionCursor } | null = null;

  const send: ChatLLM["send"] = async ({ messages, threadId, signal }): Promise<Response> => {
    const state = loadSession(storage, threadId);
    // Legacy cursors saved without an ownership proof cannot continue an existing session;
    // start a fresh owned session instead.
    const canContinue = Boolean(state.sessionId && state.sessionProof);

    const deliverPath = canContinue
      ? `${EVE_PREFIX}/session/${encodeURIComponent(state.sessionId!)}`
      : `${EVE_PREFIX}/session`;
    const deliverBody: Record<string, unknown> = { message: latestUserText(messages) };
    const delivered = await fetch(deliverPath, {
      method: "POST",
      // The thread id tells the Eve agent which OpenUI Cloud conversation to save to.
      headers: {
        "content-type": "application/json",
        "x-openui-thread-id": threadId,
        ...(canContinue && state.sessionProof
          ? { [SESSION_PROOF_HEADER]: state.sessionProof }
          : {}),
      },
      body: JSON.stringify(deliverBody),
      signal,
    });
    if (!delivered.ok) {
      throw new Error(`Eve session POST failed (${delivered.status}): ${await delivered.text()}`);
    }

    const meta = (await delivered.json().catch(() => ({}))) as { sessionId?: string };
    const sessionId =
      meta.sessionId ??
      delivered.headers.get(SESSION_ID_HEADER)?.trim() ??
      (canContinue ? state.sessionId : undefined);
    if (!sessionId) throw new Error("Eve did not return a session id.");

    const sessionProof =
      delivered.headers.get(SESSION_PROOF_HEADER)?.trim() ??
      (canContinue ? state.sessionProof : undefined);
    if (!sessionProof) throw new Error("Eve did not return a session ownership proof.");

    const streamIndex = canContinue && state.sessionId === sessionId ? state.streamIndex : 0;
    active = { threadId, state: { sessionId, sessionProof, streamIndex } };
    saveSession(storage, threadId, active.state);

    const streamPath =
      `${EVE_PREFIX}/session/${encodeURIComponent(sessionId)}/stream` +
      (streamIndex > 0 ? `?startIndex=${streamIndex}` : "");

    const streamed = await fetch(streamPath, {
      headers: { [SESSION_PROOF_HEADER]: sessionProof },
      signal,
    });
    if (!streamed.ok || !streamed.body) {
      throw new Error(`Eve session stream GET failed (${streamed.status}).`);
    }
    return streamed;
  };

  return {
    send,
    streamProtocol: eveAdapter({
      onEvent: (event) => {
        if (!active) return;
        const { threadId, state } = active;
        // Completed and failed sessions are terminal: reset so the next
        // message starts a fresh one. Waiting keeps the resumable cursor.
        if (event.type === "session.completed" || event.type === "session.failed") {
          active = null;
          saveSession(storage, threadId, { streamIndex: 0 });
          return;
        }
        active.state = { ...state, streamIndex: state.streamIndex + 1 };
        saveSession(storage, threadId, active.state);
        if (event.type === "session.waiting") {
          active = null;
        }
      },
    }),
  };
}
