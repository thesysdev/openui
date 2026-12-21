// @openuidev/angular-lang: Angular views over the lang-core runtime kit
// (@openuidev/lang-core/runtime). Names map to react-lang's exports.ts; see README "API parity".

// 0.4 names kept as deprecated aliases. Local declarations, not `export ... from`: the bundled
// .d.ts merges re-exports into one statement and drops their @deprecated JSDoc.
import type {
  OpenUIErrorCode as CoreOpenUIErrorCode,
  ValidationErrorCode as CoreValidationErrorCode,
} from "@openuidev/lang-core";
import {
  parse as coreParse,
  resolveStateField as coreResolveStateField,
  stripReactiveAssign as coreStripReactiveAssign,
} from "@openuidev/lang-core";
import type { ToolProviderInput as CoreToolProviderInput } from "@openuidev/lang-core/runtime";

// ── Define a library ──
export { action, defineAction, defineFunction, steps, tagSchemaId } from "@openuidev/lang-core";
export type { ActionRef, DefinedAction, DefinedFunction } from "@openuidev/lang-core";
export { createLibrary, defineComponent } from "./lib/library";
export type {
  ComponentGroup,
  ComponentRenderer,
  ComponentRenderProps,
  DefinedComponent,
  Library,
  LibraryDefinition,
  LibraryExtension,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "./lib/library";

// ── Renderer (react-lang Renderer, Renderer.Root = <openui-renderer> with projected slots) ──
export type { ActionConfig, ToolProviderInput } from "@openuidev/lang-core/runtime";
export {
  OpenUiRenderNodeComponent,
  OpenUiRenderNodeComponent as RenderNode,
} from "./lib/render-node.component";
export {
  injectRendererQuery,
  OpenUiRendererContent,
  OpenUiRendererDefaultContent,
  OpenUiRendererQueryError,
  OpenUiRendererQueryLoading,
  OpenUiRendererRetry,
  OpenUiSlotContent,
} from "./lib/renderer-slots";
export type { RendererQueryState } from "./lib/renderer-slots";
export {
  OpenUiRendererComponent,
  OpenUiRendererComponent as Renderer,
} from "./lib/renderer.component";
export type { OpenUiRendererProps, OpenUiRendererProps as RendererProps } from "./lib/types";
/** @deprecated Use `ToolProviderInput` (kept for one minor). */
export type OpenUiToolProvider = CoreToolProviderInput;

// ── Action types ──
export { ACTION_STEPS, BuiltinActionType } from "@openuidev/lang-core";
export type {
  ActionEvent,
  ActionPlan,
  ActionStep,
  ElementNode,
  LibraryActionEvent,
  OpenUIError,
  ParseResult,
} from "@openuidev/lang-core";
/** @deprecated Import `OpenUIErrorCode` from `@openuidev/lang-core` (kept for one minor). */
export type OpenUIErrorCode = CoreOpenUIErrorCode;
/** @deprecated Import `ValidationErrorCode` from `@openuidev/lang-core` (kept for one minor). */
export type ValidationErrorCode = CoreValidationErrorCode;

// ── Parser (server-side use), message protocol, prompts, edit/merge ──
export {
  buildMessage,
  createParser,
  createStreamingParser,
  generatePrompt,
  generateSystemPrompt,
  mergeStatements,
  parseMessage,
} from "@openuidev/lang-core";
export type {
  BuildMessageInput,
  ComponentPromptSpec,
  LibraryJSONSchema,
  ParsedMessage,
  ParseMessageOptions,
  PromptSpec,
  SystemPromptOptions,
  SystemPromptSpec,
  ToolSpec,
} from "@openuidev/lang-core";
/** @deprecated Use `createParser(schema).parse(text)`, or import `parse` from `@openuidev/lang-core` (kept for one minor). */
export const parse: typeof coreParse = coreParse;

// ── Context for component authors (react-lang context hooks) ──
export {
  injectEvaluationContext,
  injectFormName,
  injectGetFieldValue,
  injectIsQueryLoading,
  injectIsStreaming,
  injectOpenUiContext,
  injectRenderNode,
  injectSetDefaultValue,
  injectSetFieldValue,
  injectStateField,
  injectStore,
  injectTriggerAction,
  setDefaultValue,
} from "./lib/context";
export type {
  FormNameArg,
  InjectedStateField,
  OpenUiContextValue,
  SetDefaultValueOptions,
  StateFieldOptions,
} from "./lib/context";
export { injectOpenUiForm, provideOpenUiForm } from "./lib/form";
export type { OpenUiForm } from "./lib/form";
export { OPENUI_CONTEXT, OPENUI_FORM_NAME } from "./lib/tokens";

// ── Runtime: reactive bindings, tools, field binding ──
export { extractToolResult, isReactiveAssign, ToolNotFoundError } from "@openuidev/lang-core";
export type {
  EvaluationContext,
  McpClientLike,
  ReactiveAssign,
  StateField,
  ToolProvider,
} from "@openuidev/lang-core";
export { reactive } from "@openuidev/lang-core/runtime";
/** @deprecated Use `injectStateField()`, or import `resolveStateField` from `@openuidev/lang-core` (kept for one minor). */
export const resolveStateField: typeof coreResolveStateField = coreResolveStateField;
/** @deprecated Import `stripReactiveAssign` from `@openuidev/lang-core` (kept for one minor). */
export const stripReactiveAssign: typeof coreStripReactiveAssign = coreStripReactiveAssign;

// ── Form validation ──
export {
  builtInValidators,
  parseRules,
  parseStructuredRules,
  validate,
} from "@openuidev/lang-core";
export type { ParsedRule, ValidatorFn } from "@openuidev/lang-core";
export {
  createFormValidation,
  injectFormValidation,
  OPENUI_FORM_VALIDATION,
  provideFormValidation,
} from "./lib/validation";
export type { FormValidationContextValue } from "./lib/validation";
