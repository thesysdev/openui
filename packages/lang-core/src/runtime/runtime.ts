// @openuidev/lang-core/runtime — the kit a framework renderer is built on (see PORTING.md).

// ── Message runtime ──
export type { ActionConfig, TriggerAction } from "./message/actions";
export { renderErrorOf } from "./message/errors";
export { createMessageRuntime } from "./message/runtime";
export type {
  MessageCallbacks,
  MessageInputs,
  MessageRuntime,
  MessageTree,
  MessageView,
} from "./message/runtime";
export type { DefaultValueRequest } from "./message/state";
export type { ToolProviderInput } from "./message/tools";

// ── View helpers ──
export { reactive } from "../reactive";
export { createFieldValidator } from "./field-validator";
export type { FieldErrors, FieldErrorsCell, FieldValidator } from "./field-validator";
export { rendersSame } from "./renders-same";

// ── Stored responses (OpenUI Cloud bundles) ──
export { parseResponseBundle } from "./message/response";
export type { ResponseBundle, ResponseMetadata } from "./message/response";
