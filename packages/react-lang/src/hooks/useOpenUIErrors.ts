import { type OpenUIError, type ParseResult, type QuerySnapshot } from "@openuidev/lang-core";
import { phasesOf } from "@openuidev/lang-core/internal/react";
import type { MessageRuntime } from "@openuidev/lang-core/runtime";
import { useEffect, useRef, useState } from "react";
import type { Library } from "../library";

type CurrentRef<T> = { current: T };

export interface OpenUIErrorsResult {
  errorsRef: CurrentRef<OpenUIError[]>;
  errorRevision: number;
}

export interface UseOpenUIErrorsOptions {
  response: string | null;
  isStreaming: boolean;
  result: ParseResult | null;
  evaluatedResult: ParseResult | null;
  library: Library;
  querySnapshot: QuerySnapshot;
  parseExceptionRef: CurrentRef<OpenUIError | null>;
  runtimeErrorsRef: CurrentRef<OpenUIError[]>;
  /** The message runtime: it drains render errors and delivers to its `onError` callback. */
  runtime: MessageRuntime;
}

/**
 * React's error slot: one effect that asks the runtime to report, with React's dependency list.
 * The runtime collects, deduplicates and delivers to `onError` (see `@openuidev/lang-core/runtime`).
 */
export function useOpenUIErrors({
  response,
  isStreaming,
  result,
  evaluatedResult,
  library,
  querySnapshot,
  parseExceptionRef,
  runtimeErrorsRef,
  runtime,
}: UseOpenUIErrorsOptions): OpenUIErrorsResult {
  const errorsRef = useRef<OpenUIError[]>([]);
  const [errorRevision, setErrorRevision] = useState(0);

  useEffect(() => {
    const report = phasesOf(runtime).reportErrors(
      {
        response,
        isStreaming,
        result,
        library,
        parseError: parseExceptionRef.current,
        runtimeErrors: runtimeErrorsRef.current,
        queryErrors: querySnapshot.__openui_errors,
      },
      () => setErrorRevision((revision) => revision + 1),
    );
    errorsRef.current = report.errors;
  }, [
    isStreaming,
    response,
    result,
    evaluatedResult,
    querySnapshot,
    library,
    parseExceptionRef,
    runtimeErrorsRef,
  ]);

  return { errorsRef, errorRevision };
}
