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
