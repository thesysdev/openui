/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIErrors.ts.
 */
import type { Library } from "../../library";
import { enrichErrors } from "../../parser/enrich-errors";
import type { OpenUIError, ParseResult } from "../../parser/types";

/** Everything one error report reads, in the order errors are listed. */
interface ErrorInput {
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
  /**
   * False when the commit registered a query the render read before it existed: the port renders
   * again with the query's defaults.
   */
  settled: boolean;
}

/** A component that failed to render, as an element boundary reports it. */
export interface RenderFailure {
  component: string;
  error: unknown;
}

function renderErrorOf({ component, error }: RenderFailure): OpenUIError {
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

interface ErrorReporter {
  /**
   * Collect, deduplicate against the last delivery, and deliver to `onError` (or one
   * `console.error` without it).
   */
  report(input: ErrorInput, onError: ((errors: OpenUIError[]) => void) | undefined): void;
  /**
   * Record or clear a boundary's render failure. A failure while streaming is not reported; it
   * only marks the boundary. True when the reported list changes.
   */
  setRenderError(owner: object, failure: RenderFailure | null, isStreaming: boolean): boolean;
  clearRenderErrors(): void;
  /** The list last delivered (`[]` while streaming). */
  current(): OpenUIError[];
}

export function createErrorReporter(): ErrorReporter {
  let lastErrorKey = "";
  let lastErrors: OpenUIError[] = [];
  // One render error per element boundary, listed after the runtime errors.
  const renderErrors = new Map<object, OpenUIError>();
  // Boundaries that failed while streaming and have not rendered since.
  const failedWhileStreaming = new Set<object>();
  // Render errors of those boundaries' first attempts after the stream. react-lang's boundary
  // retries a failed element after the commit's effects (queries registered, defaults set), so
  // a failure that only lasts until then never reaches onError. These are listed only once no
  // commit registers a query the render read before it existed.
  const afterStream = new Set<object>();

  return {
    report(input, onError) {
      if (input.isStreaming) {
        // Clear stale errors so correction-loop consumers receive a clean signal
        // while the next response is being generated.
        if (lastErrorKey !== "") {
          lastErrorKey = "";
          lastErrors = [];
          onError?.([]);
        }
        return;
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
      for (const [owner, error] of renderErrors) {
        if (input.settled || !afterStream.has(owner)) errors.push(error);
      }
      if (input.settled) afterStream.clear();
      errors.push(...(input.queryErrors ?? []));

      const errorKey = JSON.stringify(errors);
      if (errorKey === lastErrorKey) return;

      lastErrorKey = errorKey;
      lastErrors = errors;
      if (onError) {
        onError(errors);
      } else if (errors.length > 0) {
        console.error(formatErrorsMessage(errors));
      }
    },

    setRenderError(owner, failure, isStreaming) {
      if (!failure) {
        failedWhileStreaming.delete(owner);
        afterStream.delete(owner);
        return renderErrors.delete(owner);
      }
      if (isStreaming) {
        failedWhileStreaming.add(owner);
        afterStream.delete(owner);
        return renderErrors.delete(owner);
      }
      if (failedWhileStreaming.delete(owner)) afterStream.add(owner);
      const error = renderErrorOf(failure);
      if (renderErrors.get(owner)?.message === error.message) return false;
      renderErrors.set(owner, error);
      return true;
    },

    current: () => lastErrors,

    clearRenderErrors() {
      renderErrors.clear();
      failedWhileStreaming.clear();
      afterStream.clear();
    },
  };
}
