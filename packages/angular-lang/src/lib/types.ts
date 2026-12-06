import type { Type } from "@angular/core";
import type { LibraryActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import type { Library } from "./library";

/**
 * The `<openui-renderer>` inputs, with each output as a callback (`(action)` is `onAction`, and
 * so on). For host integrations that pass renderer props around; the component itself takes
 * inputs and emits outputs.
 */
export interface OpenUiRendererProps<L extends Library = Library> {
  response: string | null;
  library: L | null;
  isStreaming?: boolean;
  initialState?: Record<string, unknown>;
  toolProvider?: ToolProviderInput;
  queryLoader?: Type<unknown> | null;
  /** Typed by the library's custom actions. */
  onAction?: (event: LibraryActionEvent<L>) => void;
  onStateUpdate?: (state: Record<string, unknown>) => void;
  onParseResult?: (result: ParseResult | null) => void;
  onError?: (errors: OpenUIError[]) => void;
}
