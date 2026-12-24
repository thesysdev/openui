// @openuidev/lang-core/runtime — the kit a framework renderer is built on.

// ── Renderer runtime: one per message ──
export type { ActionConfig, TriggerAction } from "./renderer/actions";
export type { RenderFailure } from "./renderer/errors";
export { createRendererRuntime } from "./renderer/runtime";
export type { DefaultValueRequest } from "./renderer/state";
export type { ToolProviderInput } from "./renderer/tools";
export type {
  RendererCallbacks,
  RendererOptions,
  RendererRuntime,
  RendererTree,
  RendererView,
} from "./renderer/types";

// ── View helpers ──
export { reactive } from "../reactive";
export { createFieldValidator } from "./field-validator";
export type { FieldErrors, FieldErrorsCell, FieldValidator } from "./field-validator";
export { rendersSame } from "./renders-same";

// ── Devtools and observability events ──
export {
  DEVTOOLS_LIBRARIES_KEY,
  LIBRARY_EVENT_KIND,
  STREAM_EVENT_KIND,
  STREAM_PHASE_SETTLED,
  STREAM_PHASE_STREAMING,
  STREAM_PHASE_UNMOUNTED,
  advanceStreamingObservability,
  createStreamPublisher,
  createStreamingObservabilityState,
  libraryKey,
  publishLibrary,
  publishedLibrary,
  unmountStreamingObservability,
} from "./devtools";
export type {
  SettledStreamEventDetail,
  StreamParserMetadata,
  StreamPhase,
  StreamPublisher,
  StreamSnapshot,
  StreamingObservabilityState,
  StreamingObservabilityUpdate,
} from "./devtools";
