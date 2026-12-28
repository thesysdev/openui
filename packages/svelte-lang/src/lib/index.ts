import "./devtoolsBootstrap.js";

// ─── Component definition ───

export { action, defineAction, defineFunction, steps, tagSchemaId } from "@openuidev/lang-core";
export type {
  ActionRef,
  ComponentGroup,
  DefinedAction,
  DefinedFunction,
  LibraryJSONSchema,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "@openuidev/lang-core";
export { createLibrary, defineComponent } from "./library.js";
export type {
  ComponentRenderProps,
  ComponentRenderer,
  DefinedComponent,
  Library,
  LibraryDefinition,
  LibraryExtension,
} from "./library.js";

// ─── Renderer ───

export type { ActionConfig, ToolProviderInput } from "@openuidev/lang-core/runtime";
export type { RendererProps } from "./renderer-props.js";

export { getRendererQuery } from "./renderer-context.js";
export type { RendererQueryState } from "./renderer-context.js";
export { default as Renderer } from "./Renderer.svelte";
export { default as RendererContent } from "./RendererContent.svelte";
export { default as RendererDefaultContent } from "./RendererDefaultContent.svelte";
export { default as RendererQueryError } from "./RendererQueryError.svelte";
export { default as RendererQueryLoading } from "./RendererQueryLoading.svelte";
export { default as RendererRetry } from "./RendererRetry.svelte";
export { default as RendererRoot } from "./RendererRoot.svelte";

// ─── Context (for use inside component renderers) ───

export {
  getFormName,
  getGetFieldValue,
  getIsStreaming,
  getOpenUIContext,
  getSetFieldValue,
  getTriggerAction,
  setFormNameContext,
  setOpenUIContext,
  useSetDefaultValue,
} from "./context.svelte.js";
export type { FormNameArg, OpenUIContextValue } from "./context.svelte.js";

// ─── Reactive bindings and field state ───

export { ToolNotFoundError, extractToolResult, isReactiveAssign } from "@openuidev/lang-core";
export type {
  EvaluationContext,
  McpClientLike,
  ReactiveAssign,
  StateField,
  ToolProvider,
} from "@openuidev/lang-core";
export { reactive } from "@openuidev/lang-core/runtime";
export { createStateField } from "./state-field.svelte.js";

// ─── Form validation ───

export {
  createFormValidation,
  getFormValidation,
  setFormValidationContext,
} from "./validation.svelte.js";
export type { FormValidationContextValue } from "./validation.svelte.js";

export {
  builtInValidators,
  parseRules,
  parseStructuredRules,
  validate,
} from "@openuidev/lang-core";
export type { ParsedRule, ValidatorFn } from "@openuidev/lang-core";

// ─── Re-exports from lang-core (actions, parser, messages, prompts) ───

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

export { createParser, createStreamingParser } from "@openuidev/lang-core";

export { buildMessage, parseMessage } from "@openuidev/lang-core";
export type { BuildMessageInput, ParseMessageOptions, ParsedMessage } from "@openuidev/lang-core";

export { generatePrompt, generateSystemPrompt } from "@openuidev/lang-core";
export type {
  ComponentPromptSpec,
  PromptSpec,
  SystemPromptOptions,
  SystemPromptSpec,
  ToolSpec,
} from "@openuidev/lang-core";

export { mergeStatements } from "@openuidev/lang-core";
