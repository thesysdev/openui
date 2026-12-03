// @openuidev/angular-lang: Angular views over the lang-core runtime kit
// (@openuidev/lang-core/runtime). Names map to react-lang's exports.ts; see README "API parity".

// ── Define a library ──
export { action, defineAction, defineFunction, steps, tagSchemaId } from "@openuidev/lang-core";
export type { ActionRef, DefinedAction, DefinedFunction } from "@openuidev/lang-core";
export { createLibrary, defineComponent } from "./lib/library";
export type {
  ComponentGroup,
  ComponentRenderProps,
  ComponentRenderer,
  DefinedComponent,
  Library,
  LibraryDefinition,
  LibraryExtension,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "./lib/library";

// ── Renderer (react-lang Renderer, Renderer.Root = <openui-renderer> with projected slots) ──
export type {
  ActionConfig,
  DefaultValueRequest,
  ToolProviderInput,
  TriggerAction,
} from "@openuidev/lang-core/runtime";
export {
  OpenUiRenderNodeComponent,
  OpenUiRenderNodeComponent as RenderNode,
} from "./lib/render-node.component";
export {
  OPENUI_RENDERER,
  OpenUiRendererContent,
  OpenUiRendererDefaultContent,
  OpenUiRendererQueryError,
  OpenUiRendererQueryLoading,
  OpenUiRendererRetry,
  injectRendererQuery,
} from "./lib/renderer-slots";
export type { RendererQueryState, RendererSlotContext } from "./lib/renderer-slots";
export {
  OpenUiRendererComponent,
  OpenUiRendererComponent as Renderer,
} from "./lib/renderer.component";
export type { OpenUiRendererProps, OpenUiRendererProps as RendererProps } from "./lib/types";
/** @deprecated Use `ToolProviderInput` (kept for one minor). */
export type { ToolProviderInput as OpenUiToolProvider } from "@openuidev/lang-core/runtime";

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
  ParseMessageOptions,
  ParsedMessage,
  PromptSpec,
  SystemPromptOptions,
  SystemPromptSpec,
  ToolSpec,
} from "@openuidev/lang-core";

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
} from "./lib/context";
export type { FormNameArg, OpenUiContextValue, SetDefaultValueOptions } from "./lib/context";
export { OPENUI_FORM, injectOpenUiForm, provideOpenUiForm } from "./lib/form";
export type { OpenUiForm } from "./lib/form";
export { OPENUI_CONTEXT, OPENUI_FORM_NAME } from "./lib/tokens";

// ── Runtime: reactive bindings, tools, field binding ──
export { ToolNotFoundError, extractToolResult, isReactiveAssign } from "@openuidev/lang-core";
export type {
  EvaluationContext,
  McpClientLike,
  ReactiveAssign,
  StateField,
  ToolProvider,
} from "@openuidev/lang-core";
export { reactive } from "@openuidev/lang-core/runtime";

// ── Form validation ──
export {
  builtInValidators,
  parseRules,
  parseStructuredRules,
  validate,
} from "@openuidev/lang-core";
export type { ParsedRule, ValidatorFn } from "@openuidev/lang-core";
export type { FieldErrors } from "@openuidev/lang-core/runtime";
export {
  OPENUI_FORM_VALIDATION,
  createFormValidation,
  injectFormValidation,
  provideFormValidation,
} from "./lib/validation";
export type { FormValidationContextValue } from "./lib/validation";
