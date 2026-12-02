/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIErrors.ts:30-125.
 */
import type { Library } from "../../library";
import { enrichErrors } from "../../parser/enrich-errors";
import type { OpenUIError, ParseResult } from "../../parser/types";

/** Everything one error report reads, in the order errors are listed. */
export interface ErrorInput {
  /** The program (protocol markers stripped). */
  response: string | null;
  /** The raw streaming flag: while streaming, errors are cleared, not reported. */
  isStreaming: boolean;
  /** The raw parse result. */
  result: ParseResult | null;
  library: Pick<Library, "root" | "components" | "toJSONSchema">;
  parseError: OpenUIError | null;
  runtimeErrors: readonly OpenUIError[];
  /** The query manager's `__openui_errors`. */
  queryErrors: readonly OpenUIError[] | undefined;
}

/** The outcome of one report: the current list, and whether it changed (and was delivered). */
export interface ErrorReport {
  errors: OpenUIError[];
  changed: boolean;
}

/** The `render-error` an element boundary reports for a component that failed to render. */
export function renderErrorOf(component: string, error: unknown): OpenUIError {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    source: "runtime",
    code: "render-error",
    component,
    message: `Component ${component} render failed: ${detail}`,
  };
}

const RELIABILITY_DOCS_URL = "https://www.openui.com/docs/openui-lang/reliability";

function formatErrorsMessage(errors: OpenUIError[]): string {
  const lines = errors.map((error) => `  - ${error.source}/${error.code}: ${error.message}`);
  return [
    `[openui] Rendered with ${errors.length} error${errors.length === 1 ? "" : "s"}:`,
    ...lines,
    `See ${RELIABILITY_DOCS_URL} for how to fix and prevent these errors.`,
  ].join("\n");
}

export interface ErrorReporter {
  /**
   * Collect, deduplicate against the last delivery, and deliver to `onError` (or one
   * `console.error` without it). `drainRenderErrors` runs only on the non-streaming path.
   * `onChanged` runs before delivery when the list changed.
   */
  report(
    input: ErrorInput,
    drainRenderErrors: () => readonly OpenUIError[],
    onError: ((errors: OpenUIError[]) => void) | undefined,
    onChanged?: () => void,
  ): ErrorReport;
}

export function createErrorReporter(): ErrorReporter {
  let lastErrorKey = "";

  return {
    report(input, drainRenderErrors, onError, onChanged) {
      if (input.isStreaming) {
        // Clear stale errors so correction-loop consumers receive a clean signal
        // while the next response is being generated.
        if (lastErrorKey !== "") {
          lastErrorKey = "";
          onError?.([]);
        }
        return { errors: [], changed: false };
      }

      const errors: OpenUIError[] = [];
      const { parseError, result, library, response } = input;

      if (parseError) {
        errors.push(parseError);
      }

      // A missing or unusable entry is reported by the parser as `no-root`.
      if (response && !result?.meta.statementCount && !parseError) {
        errors.push({
          source: "parser",
          code: "parse-failed",
          message: "Response could not be parsed as valid openui-lang",
          hint: `The entire response must be valid openui-lang code starting with root = ${library.root ?? "Root"}(...)`,
        });
      }

      if (result?.meta.errors.length) {
        errors.push(
          ...enrichErrors(
            result.meta.errors,
            library.toJSONSchema(),
            Object.keys(library.components),
          ),
        );
      }

      errors.push(...input.runtimeErrors);
      errors.push(...drainRenderErrors());
      errors.push(...(input.queryErrors ?? []));

      const errorKey = JSON.stringify(errors);
      if (errorKey === lastErrorKey) return { errors, changed: false };

      lastErrorKey = errorKey;
      onChanged?.();
      if (onError) {
        onError(errors);
      } else if (errors.length > 0) {
        console.error(formatErrorsMessage(errors));
      }
      return { errors, changed: true };
    },
  };
}
