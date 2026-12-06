import type { LibraryActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import type { Snippet } from "svelte";
import type { Library } from "./library.js";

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
