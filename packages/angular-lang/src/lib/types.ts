import type { Type } from "@angular/core";
import type { ActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import type { Library } from "./library";

/**
 * The `<openui-renderer>` inputs, with each output as a callback (`(action)` is `onAction`, and
 * so on). For host integrations that pass renderer props around; the component itself takes
 * inputs and emits outputs.
 */
export interface OpenUiRendererProps {
  response: string | null;
  library: Library | null;
  isStreaming?: boolean;
  initialState?: Record<string, unknown>;
  toolProvider?: ToolProviderInput;
  queryLoader?: Type<unknown> | null;
  onAction?: (event: ActionEvent) => void;
  onStateUpdate?: (state: Record<string, unknown>) => void;
  onParseResult?: (result: ParseResult | null) => void;
  onError?: (errors: OpenUIError[]) => void;
}
