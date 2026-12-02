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
  ComponentRenderer,
  ComponentRenderProps,
  DefinedComponent,
  Library,
  LibraryDefinition,
  LibraryExtension,
} from "./library.js";

// ─── Renderer ───

import type { LibraryActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import type { Snippet } from "svelte";
import type { Library } from "./library.js";

export type {
  DefaultValueRequest,
  ResponseMetadata,
  TriggerAction,
} from "@openuidev/lang-core/runtime";
export type { ToolProviderInput };

export { getRendererQuery } from "./renderer-context.js";
export type { RendererQueryState } from "./renderer-context.js";
export { default as Renderer } from "./Renderer.svelte";
export { default as RendererContent } from "./RendererContent.svelte";
export { default as RendererDefaultContent } from "./RendererDefaultContent.svelte";
export { default as RendererQueryError } from "./RendererQueryError.svelte";
export { default as RendererQueryLoading } from "./RendererQueryLoading.svelte";
export { default as RendererRetry } from "./RendererRetry.svelte";
export { default as RendererRoot } from "./RendererRoot.svelte";

/** Props accepted by the Renderer and RendererRoot components. */
export interface RendererProps<L extends Library = Library> {
  /** Raw response: openui-lang code, or a stored message with protocol markers (see buildMessage). */
  response: string | null;
  /** Component library from createLibrary(). */
  library: L;
  /** Whether the LLM is still streaming (form interactions disabled during streaming). */
  isStreaming?: boolean;
  /** Callback when a component triggers an action. Typed by the library's custom actions. */
  onAction?: (event: LibraryActionEvent<L>) => void;
  /** Called whenever the state store changes (not for declared defaults). */
  onStateUpdate?: (state: Record<string, unknown>) => void;
  /**
   * Initial state to hydrate on load (e.g. from a previously persisted message).
   * `$`-prefixed keys are binding values; other keys are form state
   * (`{ formName: { fieldName: { value, componentType } } }`).
   */
  initialState?: Record<string, any>;
  /** Called with the raw parse result whenever it changes. */
  onParseResult?: (result: ParseResult | null) => void;
  /**
   * Tool provider for Query()/Mutation() calls: a map of async functions keyed by tool name,
   * or an MCP client (any object with `callTool({ name, arguments })`).
   */
  toolProvider?: ToolProviderInput;
  /** Custom loading indicator. Defaults to a spinner. */
  queryLoader?: Snippet;
  /**
   * Structured, LLM-friendly errors from the parser, runtime, rendering and queries.
   * Can include warnings (`severity: "warning"`). Called with [] when all errors are resolved.
   * Without it, errors are logged once with console.error.
   */
  onError?: (errors: OpenUIError[]) => void;
  /** Custom slot composition. Omit to keep content visible with a loading indicator. */
  children?: Snippet;
}

// ─── Context (for use inside component renderers) ───

export {
  getFormName,
  getGetFieldValue,
  getIsQueryLoading,
  getIsStreaming,
  getOpenUIContext,
  getSetFieldValue,
  getTriggerAction,
  setFormNameContext,
  setOpenUIContext,
  useSetDefaultValue,
} from "./context.svelte.js";
export type { ActionConfig, OpenUIContextValue } from "./context.svelte.js";

// ─── Reactive bindings and field state ───

export { extractToolResult, isReactiveAssign, ToolNotFoundError } from "@openuidev/lang-core";
export type {
  EvaluationContext,
  McpClientLike,
  ReactiveAssign,
  StateField,
  ToolProvider,
} from "@openuidev/lang-core";
export { reactive } from "@openuidev/lang-core/runtime";
export { useStateField } from "./state-field.svelte.js";

// ─── Form validation ───

export type { FieldErrors } from "@openuidev/lang-core/runtime";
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
export type { BuildMessageInput, ParsedMessage, ParseMessageOptions } from "@openuidev/lang-core";

export { generatePrompt, generateSystemPrompt } from "@openuidev/lang-core";
export type {
  ComponentPromptSpec,
  PromptSpec,
  SystemPromptOptions,
  SystemPromptSpec,
  ToolSpec,
} from "@openuidev/lang-core";

export { mergeStatements } from "@openuidev/lang-core";
