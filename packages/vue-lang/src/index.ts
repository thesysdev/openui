// ─── Component definition ───

export { action, defineAction, defineFunction, steps, tagSchemaId } from "@openuidev/lang-core";
export type { ActionRef, DefinedAction, DefinedFunction } from "@openuidev/lang-core";
export { componentRenderProps, createLibrary, defineComponent, defineRenderer } from "./library.js";
export type {
  ComponentGroup,
  ComponentRenderProps,
  ComponentRenderer,
  DefinedComponent,
  Library,
  LibraryDefinition,
  LibraryExtension,
  LibraryJSONSchema,
  PromptOptions,
  RenderNodeResult,
  SubComponentOf,
  ToolDescriptor,
} from "./library.js";

// ─── Renderer and slots ───

export type { ResponseMetadata, ToolProviderInput } from "@openuidev/lang-core/runtime";
export {
  Renderer,
  RendererContent,
  RendererDefaultContent,
  RendererQueryError,
  RendererQueryLoading,
  RendererRetry,
  RendererRoot,
  useRendererQuery,
} from "./Renderer.js";
export type { RendererComponent, RendererProps, RendererQueryState } from "./Renderer.js";

// ─── Context (composables for use inside component renderers) ───

export type { DefaultValueRequest, TriggerAction } from "@openuidev/lang-core/runtime";
export {
  provideFormName,
  provideOpenUIContext,
  useFormName,
  useGetFieldValue,
  useIsQueryLoading,
  useIsStreaming,
  useOpenUI,
  useRenderNode,
  useSetDefaultValue,
  useSetFieldValue,
  useTriggerAction,
} from "./context.js";
export type { ActionConfig, OpenUIContextValue } from "./context.js";

// ─── State fields and reactive props ───

export { isReactiveAssign } from "@openuidev/lang-core";
export type { ReactiveAssign, StateField } from "@openuidev/lang-core";
export { reactive } from "@openuidev/lang-core/runtime";
export { useStateField } from "./useStateField.js";

// ─── Form validation ───

export type { FieldErrors } from "@openuidev/lang-core/runtime";
export { createFormValidation, provideFormValidation, useFormValidation } from "./validation.js";
export type { FormValidationContextValue } from "./validation.js";

export {
  builtInValidators,
  parseRules,
  parseStructuredRules,
  validate,
} from "@openuidev/lang-core";
export type { ParsedRule, ValidatorFn } from "@openuidev/lang-core";

// ─── Actions ───

export { ACTION_STEPS, BuiltinActionType } from "@openuidev/lang-core";
export type { ActionEvent, ActionPlan, ActionStep, LibraryActionEvent } from "@openuidev/lang-core";

// ─── Runtime re-exports from lang-core ───

export { ToolNotFoundError, extractToolResult } from "@openuidev/lang-core";
export type {
  ElementNode,
  EvaluationContext,
  McpClientLike,
  OpenUIError,
  ParseResult,
  ToolProvider,
} from "@openuidev/lang-core";

// ─── Parser, message protocol, prompts and edits ───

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
  ParseMessageOptions,
  ParsedMessage,
  PromptSpec,
  SystemPromptOptions,
  SystemPromptSpec,
  ToolSpec,
} from "@openuidev/lang-core";
