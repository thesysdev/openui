import type { OpenUIError, ParseResult } from "@openuidev/lang-core";
import { createStreamPublisher, type StreamPublisher } from "@openuidev/lang-core/runtime";
import { useEffect, useRef } from "react";
import { STREAM_EVENT_KIND } from "./streamEvent";

export {
  advanceStreamingObservability,
  createStreamingObservabilityState,
  unmountStreamingObservability,
  type StreamingObservabilityState,
  type StreamingObservabilityUpdate,
} from "@openuidev/lang-core/runtime";

type CurrentRef<T> = { current: T };

export interface UseStreamingObservabilityOptions {
  response: string | null;
  isStreaming: boolean;
  result: ParseResult | null;
  errorsRef: CurrentRef<OpenUIError[]>;
  errorRevision: number;
  publish?: boolean;
  /** `createLibrary()` instance id, echoed on stream events for Debug matching. */
  __libraryId?: string;
}

/**
 * Publishes the incremental OpenUI Lang stream lifecycle (lang-core's stream publisher under
 * react-lang's event kind). The stable id is created only once this Renderer actually streams.
 */
export function useStreamingObservability({
  response,
  isStreaming,
  result,
  errorsRef,
  errorRevision,
  publish = true,
  __libraryId,
}: UseStreamingObservabilityOptions): void {
  const publisherRef = useRef<StreamPublisher | null>(null);
  publisherRef.current ??= createStreamPublisher(STREAM_EVENT_KIND);

  useEffect(() => {
    const publisher = publisherRef.current!;
    return () => publisher.unmount();
  }, []);

  useEffect(() => {
    if (!publish) return;
    publisherRef.current!.update({
      response,
      isStreaming,
      result,
      errors: errorsRef.current,
      __libraryId,
    });
  }, [publish, isStreaming, response, result, errorsRef, errorRevision, __libraryId]);
}
