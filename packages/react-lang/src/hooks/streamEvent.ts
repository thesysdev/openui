/**
 * The stream lifecycle events this package emits on `@openuidev/observability`. The lifecycle and
 * payload live in `@openuidev/lang-core/runtime`, which other frameworks emit as `openui:stream`;
 * react-lang keeps its own kind. Duplicated (not imported) in `@openuidev/observability-cloud`
 * (src/events/stream.ts): keep the strings in sync.
 */
import type { SettledStreamEventDetail as CoreSettledStreamEventDetail } from "@openuidev/lang-core/runtime";

export {
  STREAM_PHASE_SETTLED,
  STREAM_PHASE_STREAMING,
  STREAM_PHASE_UNMOUNTED,
  type StreamParserMetadata,
  type StreamPhase,
} from "@openuidev/lang-core/runtime";

export const STREAM_EVENT_KIND = "react-lang:stream" as const;
export type StreamEventKind = typeof STREAM_EVENT_KIND;

/** Detail payload emitted when a stream settles. */
export type SettledStreamEventDetail = CoreSettledStreamEventDetail<StreamEventKind>;
