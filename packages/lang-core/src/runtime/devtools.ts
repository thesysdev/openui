/**
 * Stream and library events for `@openuidev/devtools` and `@openuidev/observability-cloud`,
 * sent on the `@openuidev/observability` bus. Framework-free: the renderer runtime and every
 * framework package publish through here.
 */
import { observability } from "@openuidev/observability";
import type { Library } from "../library";
import type { OpenUIError, ParseResult } from "../parser/types";

/** Shared with `@openuidev/devtools` (src/lib/libraryRegistry.ts). Not a public API. */
export const DEVTOOLS_LIBRARIES_KEY = Symbol.for("openui.devtools.libraries");

export const STREAM_EVENT_KIND = "openui:stream" as const;
export const LIBRARY_EVENT_KIND = "openui:library" as const;

export const STREAM_PHASE_STREAMING = "streaming" as const;
export const STREAM_PHASE_SETTLED = "settled" as const;
/** The renderer unmounted while streaming, so the stream will never settle. */
export const STREAM_PHASE_UNMOUNTED = "unmounted" as const;
export type StreamPhase =
  typeof STREAM_PHASE_STREAMING | typeof STREAM_PHASE_SETTLED | typeof STREAM_PHASE_UNMOUNTED;

export interface StreamParserMetadata {
  incomplete: boolean;
  unresolved: unknown;
  orphaned: unknown;
  statementCount: number;
}

/** Detail payload emitted when a stream settles. */
export interface SettledStreamEventDetail<Kind extends string = typeof STREAM_EVENT_KIND> {
  id: string;
  kind: Kind;
  phase: typeof STREAM_PHASE_SETTLED;
  updateIndex: number;
  response: string | null;
  responseLength: number;
  parser?: StreamParserMetadata;
  errors: unknown[];
  errorCount: number;
  message: string;
  /** `createLibrary()` instance id for the renderer that produced this stream. */
  __libraryId?: string;
}

// ─── Library registry ───

type LibraryLike = Pick<Library, "components" | "__libraryId"> & { id?: string; root?: string };

export function libraryKey(library: Omit<LibraryLike, "__libraryId">): string {
  return library.id ?? library.root ?? Object.keys(library.components).sort().join(",");
}

/** Dev-only: stash the live library for devtools and emit a serializable registration ping. */
export function publishLibrary(
  library: LibraryLike,
  key = libraryKey(library),
  kind: string = LIBRARY_EVENT_KIND,
): void {
  const store = globalThis as { [DEVTOOLS_LIBRARIES_KEY]?: Record<string, unknown> };
  (store[DEVTOOLS_LIBRARIES_KEY] ??= {})[key] = library;
  observability.info({
    kind,
    __libraryId: library.__libraryId,
    ...(library.id !== undefined ? { id: library.id } : {}),
    ...(library.root !== undefined ? { root: library.root } : {}),
    components: Object.keys(library.components),
    message: library.id
      ? `Library "${library.id}" registered`
      : `Library registered (root: ${library.root ?? "none"})`,
  });
}

/**
 * Publishes a library and wraps its `extend` so every derived library is published under its own
 * key, not replacing its base or a sibling. Call it in development builds only.
 */
export function publishedLibrary<L extends LibraryLike & { extend?: (...args: any[]) => any }>(
  library: L,
  kind: string = LIBRARY_EVENT_KIND,
  key = libraryKey(library),
): L {
  publishLibrary(library, key, kind);
  const extend = library.extend;
  if (!extend) return library;
  let count = 0;
  return Object.assign(library, {
    extend: (...args: unknown[]) =>
      publishedLibrary(extend(...args), kind, `${key}:extend-${++count}`),
  });
}

// ─── Stream lifecycle ───

export interface StreamingObservabilityState {
  id: string | null;
  updateIndex: number;
  lastResponse: string | null;
  hasPublishedStreamingSnapshot: boolean;
  settled: boolean;
  lastSettledErrorKey: string | null;
  /** Epoch ms when this stream first published. Frozen across later snapshots. */
  startedAt: number | null;
  /** Frozen once the stream first settles, so later error republishes don't grow it. */
  durationMs: number | null;
}

export interface StreamingObservabilityUpdate {
  id: string;
  phase: StreamPhase;
  updateIndex: number;
}

let fallbackId = 0;

function createStreamId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  fallbackId += 1;
  return `openui-lang-${Date.now().toString(36)}-${fallbackId.toString(36)}`;
}

export function createStreamingObservabilityState(): StreamingObservabilityState {
  return {
    id: null,
    updateIndex: 0,
    lastResponse: null,
    hasPublishedStreamingSnapshot: false,
    settled: false,
    lastSettledErrorKey: null,
    startedAt: null,
    durationMs: null,
  };
}

function captureStreamTiming(state: StreamingObservabilityState, now = Date.now()) {
  state.startedAt ??= now;
  if (state.settled) {
    state.durationMs ??= Math.max(0, now - state.startedAt);
  }
  const elapsedMs = state.durationMs ?? Math.max(0, now - state.startedAt);
  return {
    startedAt: state.startedAt,
    elapsedMs,
    ...(state.durationMs != null ? { durationMs: state.durationMs } : {}),
  };
}

/** Advances a renderer through successive stream lifecycles. */
export function advanceStreamingObservability(
  state: StreamingObservabilityState,
  isStreaming: boolean,
  response: string | null,
  settledErrorKey: string | null = null,
  idFactory: () => string = createStreamId,
): StreamingObservabilityUpdate | null {
  if (isStreaming) {
    // A mounted renderer can be reused for another message. Once the previous
    // stream has settled, the next streaming transition starts a new identity.
    if (state.settled) Object.assign(state, createStreamingObservabilityState());

    state.id ??= idFactory();
    if (state.hasPublishedStreamingSnapshot && state.lastResponse === response) return null;

    state.hasPublishedStreamingSnapshot = true;
    state.lastResponse = response;
    state.updateIndex += 1;
    return { id: state.id, phase: STREAM_PHASE_STREAMING, updateIndex: state.updateIndex };
  }

  // A renderer mounted only for static or historical content never starts a stream.
  if (!state.id) return null;
  if (
    state.settled &&
    (settledErrorKey === null || state.lastSettledErrorKey === settledErrorKey)
  ) {
    return null;
  }

  state.updateIndex += 1;
  state.settled = true;
  state.lastSettledErrorKey = settledErrorKey;
  return { id: state.id, phase: STREAM_PHASE_SETTLED, updateIndex: state.updateIndex };
}

/** Ends a stream whose renderer unmounted before it settled. */
export function unmountStreamingObservability(
  state: StreamingObservabilityState,
): StreamingObservabilityUpdate | null {
  if (!state.id || state.settled) return null;
  state.updateIndex += 1;
  // A remount (React StrictMode) reuses this state; let it republish the stream it resumes.
  state.hasPublishedStreamingSnapshot = false;
  return { id: state.id, phase: STREAM_PHASE_UNMOUNTED, updateIndex: state.updateIndex };
}

function parserMetadata(result: ParseResult | null): StreamParserMetadata | undefined {
  if (!result) return undefined;
  return {
    incomplete: result.meta.incomplete,
    unresolved: result.meta.unresolved,
    orphaned: result.meta.orphaned,
    statementCount: result.meta.statementCount,
  };
}

export interface StreamSnapshot {
  /** The program (protocol markers stripped). */
  response: string | null;
  isStreaming: boolean;
  result: ParseResult | null;
  /** The errors last reported for this render (what `onError` received). */
  errors: OpenUIError[];
  __libraryId?: string;
}

export interface StreamPublisher {
  /** Publish this render's stream state; repeats are no-ops. */
  update(snapshot: StreamSnapshot): void;
  /** The renderer unmounted: an unsettled stream ends as `unmounted`. */
  unmount(): void;
}

/**
 * One renderer's stream lifecycle on the bus. The stable id is created only once the renderer
 * actually streams, so static or historical content publishes nothing.
 */
export function createStreamPublisher(kind: string = STREAM_EVENT_KIND): StreamPublisher {
  const state = createStreamingObservabilityState();
  let lastStreaming: { result: ParseResult | null; __libraryId?: string } = { result: null };

  return {
    update({ response, isStreaming, result, errors, __libraryId }) {
      const settledErrorKey = isStreaming ? null : JSON.stringify(errors);
      const update = advanceStreamingObservability(state, isStreaming, response, settledErrorKey);
      if (!update) return;
      const libraryIdFields = __libraryId !== undefined ? { __libraryId } : {};

      if (update.phase === STREAM_PHASE_STREAMING) {
        lastStreaming = { result, __libraryId };
        observability.info({
          id: update.id,
          kind,
          phase: update.phase,
          updateIndex: update.updateIndex,
          response,
          responseLength: response?.length ?? 0,
          parser: parserMetadata(result),
          ...captureStreamTiming(state),
          ...libraryIdFields,
          message: "OpenUI Lang is streaming",
        });
        return;
      }

      observability(errors.length > 0 ? "error" : "info", {
        id: update.id,
        kind,
        phase: STREAM_PHASE_SETTLED,
        updateIndex: update.updateIndex,
        response,
        responseLength: response?.length ?? 0,
        parser: parserMetadata(result),
        errors,
        errorCount: errors.length,
        ...captureStreamTiming(state),
        ...libraryIdFields,
        message:
          errors.length > 0
            ? `OpenUI Lang settled with ${errors.length} error${errors.length === 1 ? "" : "s"}`
            : "OpenUI Lang settled",
      } satisfies SettledStreamEventDetail<string>);
    },

    unmount() {
      const update = unmountStreamingObservability(state);
      if (!update) return;
      const { result, __libraryId } = lastStreaming;
      const startedAt = state.startedAt ?? Date.now();
      const durationMs = Math.max(0, Date.now() - startedAt);
      observability.warn({
        id: update.id,
        kind,
        phase: update.phase,
        updateIndex: update.updateIndex,
        response: state.lastResponse,
        responseLength: state.lastResponse?.length ?? 0,
        parser: parserMetadata(result),
        startedAt,
        elapsedMs: durationMs,
        durationMs,
        ...(__libraryId !== undefined ? { __libraryId } : {}),
        message: "Stream interrupted",
      });
    },
  };
}
