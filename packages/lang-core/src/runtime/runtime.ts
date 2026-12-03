// @openuidev/lang-core/runtime — the kit a framework renderer is built on (see PORTING.md).

// ── Renderer runtime ──
export type { ActionConfig, TriggerAction } from "./renderer/actions";
export { renderErrorOf } from "./renderer/errors";
export { createRendererRuntime } from "./renderer/runtime";
export type { DefaultValueRequest } from "./renderer/state";
export type { ToolProviderInput } from "./renderer/tools";
export type {
  RendererCallbacks,
  RendererInputs,
  RendererRuntime,
  RendererTree,
  RendererView,
} from "./renderer/types";

// ── View helpers ──
export { reactive } from "../reactive";
export { createFieldValidator } from "./field-validator";
export type { FieldErrors, FieldValidator } from "./field-validator";
export { rendersSame } from "./renders-same";

// ── Stored responses (OpenUI Cloud bundles) ──
export type { ResponseMetadata } from "./renderer/response";
