import { EventType, type AGUIEvent, type Interrupt } from "@ag-ui/core";

import { createId } from "./id";

/** Configuration for {@link streamOpenUI}. */
export interface StreamOpenUIOptions {
  /** LangGraph server base URL, for example `http://localhost:2024`. */
  apiUrl: string;
  /** Graph or assistant id registered on the LangGraph server. */
  assistantId: string;
  /** Optional LangSmith/LangGraph Platform API key, sent as `x-api-key`. */
  apiKey?: string;
  /** Input passed verbatim to the LangGraph run, commonly `{ messages: [...] }`. */
  input: unknown;
  /** Stream events from nested subgraphs such as DeepAgents subagents. Defaults to `true`. */
  streamSubgraphs?: boolean;
  /** Aborts the upstream LangGraph request when the caller disconnects. */
  signal?: AbortSignal;
  /** Include upstream response details and registered graph ids in errors. Defaults to `false`. */
  debug?: boolean;
  /** Delete the temporary LangGraph thread after the run. Defaults to `true`. */
  cleanupThread?: boolean;
  /** Register thread cleanup with a serverless execution context such as `waitUntil`. */
  waitUntil?: (task: Promise<void>) => void;
}

interface SSEEvent {
  event: string;
  data: string;
}

interface ToolCallState {
  id: string;
  name: string;
  started: boolean;
  ended: boolean;
  argsEmitted: boolean;
  pendingArgs: string;
}

interface NamespaceState {
  fallbackMessageId: string;
  lastWireMessageId: string | null;
  currentStep: number | undefined;
  sawTools: boolean;
  segmentClosedAfterTool: boolean;
  toolCallsByIndex: Map<string, ToolCallState>;
}

interface NormalizedToolResult {
  toolCallId: string;
  content: string;
  messageId?: string;
  isError?: boolean;
}

interface WireMetadataPayload {
  run_id?: unknown;
}

interface WireMessageMeta {
  langgraph_step?: unknown;
}

interface WireToolCallChunk {
  index?: unknown;
  id?: unknown;
  name?: unknown;
  args?: unknown;
}

interface WireToolCall {
  id?: unknown;
  name?: unknown;
  args?: unknown;
}

interface WireContentBlock {
  type?: unknown;
  text?: unknown;
  id?: unknown;
  name?: unknown;
  args?: unknown;
  index?: unknown;
  toolCallId?: unknown;
  tool_call_id?: unknown;
  output?: unknown;
  status?: unknown;
}

interface WireProviderOutputItem {
  type?: unknown;
  id?: unknown;
  call_id?: unknown;
  name?: unknown;
  arguments?: unknown;
  output?: unknown;
  status?: unknown;
}

interface WireResponseMetadata {
  output?: unknown;
}

interface WireMessage {
  type?: unknown;
  id?: unknown;
  content?: unknown;
  tool_call_chunks?: unknown;
  tool_calls?: unknown;
  tool_call_id?: unknown;
  status?: unknown;
  response_metadata?: unknown;
}

interface WireErrorPayload {
  error?: unknown;
  message?: unknown;
}

interface WireUpdatesPayload {
  __interrupt__?: unknown;
}

interface WireInterruptValue {
  reason?: unknown;
  message?: unknown;
  toolCallId?: unknown;
  tool_call_id?: unknown;
}

interface WireInterruptEntry {
  id?: unknown;
  value?: unknown;
  reason?: unknown;
  message?: unknown;
  toolCallId?: unknown;
  tool_call_id?: unknown;
  resumable?: unknown;
  when?: unknown;
  ns?: unknown;
}

const TOOL_BLOCK_TYPES = new Set([
  "tool_call",
  "tool_call_chunk",
  "server_tool_call",
  "server_tool_call_chunk",
]);

const SERVER_TOOL_BLOCK_TYPES = new Set(["server_tool_call", "server_tool_call_chunk"]);
const SERVER_TOOL_RESULT_BLOCK_TYPES = new Set(["server_tool_call_result", "server_tool_result"]);

const encoder = new TextEncoder();
const THREAD_CLEANUP_TIMEOUT_MS = 5_000;

/**
 * Starts a LangGraph run via `POST /threads/{thread_id}/runs/stream` using the
 * `messages-tuple` and `updates` stream modes and maps the response to AG-UI
 * Server-Sent Events.
 *
 * The returned stream is framework-independent and can be passed directly to
 * `new Response(...)`. Cancelling it or aborting `options.signal` aborts the
 * upstream LangGraph request (`on_disconnect: "cancel"`) and runs thread
 * cleanup when enabled.
 */
export function streamOpenUI({
  apiUrl,
  assistantId,
  apiKey,
  input,
  streamSubgraphs = true,
  signal,
  debug = false,
  cleanupThread = true,
  waitUntil,
}: StreamOpenUIOptions): ReadableStream<Uint8Array> {
  const upstreamAbort = new AbortController();
  const relay = new TransformStream<Uint8Array, Uint8Array>();
  const writer = relay.writable.getWriter();
  const reader = relay.readable.getReader();
  let closed = false;

  const abortUpstream = () => {
    closed = true;
    upstreamAbort.abort(signal?.reason);
    void writer.abort(signal?.reason).catch(() => undefined);
  };
  if (signal?.aborted) {
    abortUpstream();
  } else {
    signal?.addEventListener("abort", abortUpstream, { once: true });
  }

  const send = async (event: AGUIEvent): Promise<boolean> => {
    if (closed) return false;
    try {
      // TransformStream.write waits for downstream demand, so a fast agent
      // cannot grow an unbounded queue when the HTTP client reads slowly.
      await writer.write(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      return true;
    } catch {
      closed = true;
      upstreamAbort.abort();
      return false;
    }
  };

  const headers = buildHeaders(apiKey);
  const baseUrl = apiUrl.replace(/\/+$/, "");
  const threadId = createId();
  let threadCreated = false;
  let threadCleanupPromise: Promise<void> | undefined;

  const cleanupTemporaryThread = (): Promise<void> => {
    if (!cleanupThread || !threadCreated) return Promise.resolve();
    if (!threadCleanupPromise) {
      threadCleanupPromise = deleteThread(baseUrl, threadId, headers);
      try {
        waitUntil?.(threadCleanupPromise);
      } catch {
        // Cleanup is still awaited below when a runtime hook rejects registration.
      }
    }
    return threadCleanupPromise;
  };

  const pump = async () => {
    const translator = createStreamTranslator(send, { threadId, debug });

    try {
      const response = await fetch(`${baseUrl}/threads/${threadId}/runs/stream`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          assistant_id: assistantId,
          input,
          stream_mode: ["messages-tuple", "updates"],
          stream_subgraphs: streamSubgraphs,
          if_not_exists: "create",
          on_disconnect: "cancel",
        }),
        signal: upstreamAbort.signal,
      });

      if (!response.ok) {
        const responseText = await response.text().catch(() => "");
        const hint =
          debug && response.status === 404
            ? await getAssistantHint(baseUrl, headers, assistantId, upstreamAbort.signal)
            : undefined;
        throw new Error(
          [
            `LangGraph runs/stream failed: ${response.status}`,
            debug ? responseText.trim() || undefined : undefined,
            hint,
          ]
            .filter(Boolean)
            .join(". "),
        );
      }

      // `if_not_exists: "create"` provisions the thread once the 200 stream opens.
      threadCreated = true;
      if (!response.body) {
        throw new Error("LangGraph runs/stream returned no response body");
      }

      const eventReader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (!closed) {
        const { done, value } = await eventReader.read();
        buffer += decoder.decode(value, { stream: !done });

        const { blocks, remainder } = splitSSEBlocks(buffer);
        buffer = remainder;

        for (const block of blocks) {
          if (await translator.processBlock(block)) {
            upstreamAbort.abort();
            return;
          }
        }

        if (done) {
          if (buffer.trim() && (await translator.processBlock(buffer))) {
            upstreamAbort.abort();
            return;
          }
          await translator.finish();
          break;
        }
      }
    } catch (error) {
      if (!signal?.aborted && !closed && !translator.hasTerminated()) {
        await translator.closeOpenStreams();
        await send({
          type: EventType.RUN_ERROR,
          message:
            debug && error instanceof Error ? error.message : "Unable to complete LangGraph run",
        });
      }
    } finally {
      upstreamAbort.abort();
      signal?.removeEventListener("abort", abortUpstream);
      await cleanupTemporaryThread();
      if (!closed) {
        try {
          await writer.close();
        } catch {
          // The consumer may already have cancelled the stream.
        }
      }
      closed = true;
    }
  };

  void pump();

  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (error) {
          if (closed) {
            controller.close();
          } else {
            controller.error(error);
          }
        }
      },
      async cancel(reason) {
        closed = true;
        upstreamAbort.abort(reason);
        await Promise.allSettled([reader.cancel(reason), cleanupTemporaryThread()]);
      },
    },
    { highWaterMark: 0 },
  );
}

function createStreamTranslator(
  send: (event: AGUIEvent) => Promise<boolean>,
  { threadId, debug }: { threadId: string; debug: boolean },
) {
  let activeRunId: string | undefined;
  let activeTextMessageId: string | null = null;
  let activeTextNamespace = "";
  let duplicateMessageCounter = 0;
  let terminated = false;

  const usedMessageIds = new Set<string>();
  const namespaces = new Map<string, NamespaceState>();
  const toolCallsById = new Map<string, ToolCallState>();
  const openToolCallsById = new Map<string, ToolCallState>();
  const emittedToolResultIds = new Set<string>();
  const interrupts: Interrupt[] = [];
  const seenInterruptKeys = new Set<string>();

  const getNamespaceState = (namespace: string): NamespaceState => {
    let state = namespaces.get(namespace);
    if (!state) {
      state = {
        fallbackMessageId: createId(),
        lastWireMessageId: null,
        currentStep: undefined,
        sawTools: false,
        segmentClosedAfterTool: false,
        toolCallsByIndex: new Map<string, ToolCallState>(),
      };
      namespaces.set(namespace, state);
    }
    return state;
  };

  const allocateTextMessageId = (baseId: string): string => {
    if (!usedMessageIds.has(baseId)) {
      usedMessageIds.add(baseId);
      return baseId;
    }
    duplicateMessageCounter += 1;
    const uniqueId = `${baseId}#${duplicateMessageCounter}`;
    usedMessageIds.add(uniqueId);
    return uniqueId;
  };

  const emit = async (event: AGUIEvent): Promise<boolean> => send(event);

  const endText = async (): Promise<boolean> => {
    if (activeTextMessageId === null) return true;
    const messageId = activeTextMessageId;
    activeTextMessageId = null;
    activeTextNamespace = "";
    return emit({ type: EventType.TEXT_MESSAGE_END, messageId });
  };

  const ensureTextStart = async (namespace: string, candidateBaseId: string): Promise<boolean> => {
    if (activeTextMessageId !== null && activeTextNamespace !== namespace) {
      if (!(await endText())) return false;
    }
    if (activeTextMessageId !== null) return true;

    const messageId = allocateTextMessageId(candidateBaseId);
    activeTextMessageId = messageId;
    activeTextNamespace = namespace;
    return emit({
      type: EventType.TEXT_MESSAGE_START,
      messageId,
      role: "assistant",
    });
  };

  const emitTextDelta = async (
    namespace: string,
    candidateBaseId: string,
    delta: string,
  ): Promise<boolean> => {
    if (!delta) return true;
    if (!(await ensureTextStart(namespace, candidateBaseId))) return false;
    return emit({
      type: EventType.TEXT_MESSAGE_CONTENT,
      messageId: activeTextMessageId!,
      delta,
    });
  };

  const startToolCallIfReady = async (
    state: ToolCallState,
    nsState: NamespaceState,
    allowEmptyName = false,
  ): Promise<boolean> => {
    if (state.started || state.ended) return true;
    if (!state.name && !allowEmptyName) return true;

    // A tool call with the same id already started via an earlier chunk.
    const existing = toolCallsById.get(state.id);
    if (existing && existing !== state && existing.started) {
      state.started = true;
      state.ended = existing.ended;
      return true;
    }

    state.started = true;
    nsState.sawTools = true;
    toolCallsById.set(state.id, state);
    openToolCallsById.set(state.id, state);

    if (
      !(await emit({
        type: EventType.TOOL_CALL_START,
        toolCallId: state.id,
        toolCallName: state.name,
      }))
    ) {
      return false;
    }

    if (state.pendingArgs) {
      const pending = state.pendingArgs;
      state.pendingArgs = "";
      state.argsEmitted = true;
      return emit({
        type: EventType.TOOL_CALL_ARGS,
        toolCallId: state.id,
        delta: pending,
      });
    }

    return true;
  };

  const endToolCall = async (state: ToolCallState, nsState?: NamespaceState): Promise<boolean> => {
    if (state.ended) return true;
    if (!state.started && (state.name || state.pendingArgs) && nsState) {
      if (!(await startToolCallIfReady(state, nsState, true))) return false;
    }
    if (!state.started) {
      state.ended = true;
      return true;
    }
    state.ended = true;
    openToolCallsById.delete(state.id);
    return emit({ type: EventType.TOOL_CALL_END, toolCallId: state.id });
  };

  const endToolCallById = async (toolCallId: string): Promise<boolean> => {
    const state = toolCallsById.get(toolCallId);
    if (!state) return true;
    return endToolCall(state);
  };

  const endNamespaceToolCalls = async (nsState: NamespaceState): Promise<boolean> => {
    for (const state of nsState.toolCallsByIndex.values()) {
      if (!(await endToolCall(state, nsState))) return false;
    }
    return true;
  };

  const closeOpenStreams = async (): Promise<boolean> => {
    for (const nsState of namespaces.values()) {
      if (!(await endNamespaceToolCalls(nsState))) return false;
    }
    for (const state of openToolCallsById.values()) {
      if (!(await endToolCall(state))) return false;
    }
    return endText();
  };

  const emitToolResult = async (result: NormalizedToolResult): Promise<boolean> => {
    if (!result.toolCallId || emittedToolResultIds.has(result.toolCallId)) return true;
    emittedToolResultIds.add(result.toolCallId);

    if (!(await endToolCallById(result.toolCallId))) return false;
    if (!(await endText())) return false;

    return emit({
      type: EventType.TOOL_CALL_RESULT,
      messageId: result.messageId ?? `tool-result-${result.toolCallId}`,
      toolCallId: result.toolCallId,
      content: result.content,
      role: "tool",
      ...(result.isError ? { isError: true, error: result.content } : {}),
    });
  };

  const processToolCallChunks = async (
    chunks: unknown[],
    namespace: string,
    nsState: NamespaceState,
  ): Promise<boolean> => {
    if (activeTextMessageId !== null && activeTextNamespace !== namespace) {
      if (!(await endText())) return false;
    }

    for (const [position, item] of chunks.entries()) {
      if (!isObject(item)) continue;
      const rawChunk = item as WireToolCallChunk;

      const rawIndex = rawChunk.index;
      const indexKey =
        typeof rawIndex === "number" || typeof rawIndex === "string"
          ? String(rawIndex)
          : String(position);
      const chunkId = nonEmptyString(rawChunk.id);
      const chunkName = nonEmptyString(rawChunk.name);
      const argsDelta = typeof rawChunk.args === "string" ? rawChunk.args : "";

      let state = nsState.toolCallsByIndex.get(indexKey);
      if (state && state.started && chunkId && chunkId !== state.id) {
        if (!(await endToolCall(state, nsState))) return false;
        state = undefined;
      }

      if (!state) {
        state = {
          id: chunkId ?? createId(),
          name: chunkName ?? "",
          started: false,
          ended: false,
          argsEmitted: false,
          pendingArgs: "",
        };
        nsState.toolCallsByIndex.set(indexKey, state);
      } else if (!state.started) {
        if (chunkId) state.id = chunkId;
        if (chunkName) state.name = chunkName;
      }

      if (state.ended) continue;

      if (!state.started && state.name) {
        if (!(await startToolCallIfReady(state, nsState))) return false;
      }

      if (argsDelta.length > 0) {
        if (state.started) {
          state.argsEmitted = true;
          if (
            !(await emit({
              type: EventType.TOOL_CALL_ARGS,
              toolCallId: state.id,
              delta: argsDelta,
            }))
          ) {
            return false;
          }
        } else {
          state.pendingArgs += argsDelta;
        }
      }
    }

    return true;
  };

  const processCompleteToolCall = async (
    {
      id,
      name,
      args,
      endImmediately,
    }: { id: string; name: string; args: unknown; endImmediately: boolean },
    namespace: string,
    nsState: NamespaceState,
  ): Promise<boolean> => {
    if (activeTextMessageId !== null && activeTextNamespace !== namespace) {
      if (!(await endText())) return false;
    }

    let state = toolCallsById.get(id);
    if (!state) {
      state = {
        id,
        name,
        started: false,
        ended: false,
        argsEmitted: false,
        pendingArgs: "",
      };
      toolCallsById.set(id, state);
    } else if (!state.started && name) {
      state.name = name;
    }

    if (state.ended) return true;

    if (!state.started) {
      if (!(await startToolCallIfReady(state, nsState))) return false;
    }

    if (!state.argsEmitted) {
      const argsStr = serializeArgs(args);
      if (argsStr.length > 0) {
        state.argsEmitted = true;
        if (
          !(await emit({ type: EventType.TOOL_CALL_ARGS, toolCallId: state.id, delta: argsStr }))
        ) {
          return false;
        }
      }
    }

    if (endImmediately) {
      return endToolCall(state, nsState);
    }

    return true;
  };

  const processAIMessage = async (
    msg: WireMessage,
    meta: WireMessageMeta | undefined,
    namespace: string,
  ): Promise<boolean> => {
    const nsState = getNamespaceState(namespace);
    const wireId = nonEmptyString(msg.id);
    const step = typeof meta?.langgraph_step === "number" ? meta.langgraph_step : undefined;
    const textContent = extractTextContent(msg.content);

    const stepChanged =
      step !== undefined && nsState.currentStep !== undefined && step !== nsState.currentStep;
    const wireIdChanged =
      wireId !== undefined &&
      nsState.lastWireMessageId !== null &&
      wireId !== nsState.lastWireMessageId;
    const splitAfterTools = textContent.length > 0 && nsState.sawTools;

    if (nsState.segmentClosedAfterTool || stepChanged || wireIdChanged || splitAfterTools) {
      if (stepChanged || wireIdChanged || splitAfterTools) {
        if (!(await endNamespaceToolCalls(nsState))) return false;
        if (activeTextNamespace === namespace && !(await endText())) return false;
      }
      nsState.toolCallsByIndex.clear();
      nsState.sawTools = false;
      nsState.segmentClosedAfterTool = false;
      if (stepChanged && wireId === undefined) {
        nsState.fallbackMessageId = createId();
      }
    }

    if (wireId !== undefined) {
      nsState.lastWireMessageId = wireId;
    } else if (stepChanged) {
      nsState.lastWireMessageId = null;
    }
    if (step !== undefined) {
      nsState.currentStep = step;
    }

    const candidateBaseId =
      wireId ??
      (step !== undefined
        ? `${namespace ? `${namespace}:` : ""}langgraph-step-${step}`
        : nsState.fallbackMessageId);

    const toolCallChunks = Array.isArray(msg.tool_call_chunks) ? msg.tool_call_chunks : [];
    const hasToolCallChunks = toolCallChunks.length > 0;
    const toolCalls = !hasToolCallChunks && Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    const hasToolCalls = toolCalls.length > 0;

    const contentBlocks = Array.isArray(msg.content) ? msg.content : [];
    const contentToolBlocks = contentBlocks.filter((item): item is WireContentBlock => {
      if (!isObject(item)) return false;
      const block = item as WireContentBlock;
      if (typeof block.type !== "string") return false;
      if (hasToolCallChunks || hasToolCalls) return SERVER_TOOL_BLOCK_TYPES.has(block.type);
      return TOOL_BLOCK_TYPES.has(block.type);
    });
    const serverResultBlocks = extractServerToolResultBlocks(contentBlocks);
    const providerOutputs = extractProviderFunctionCallOutputs(msg.response_metadata);
    const providerCalls = extractProviderFunctionCalls(msg.response_metadata);
    const hasInlineToolResults = serverResultBlocks.length > 0 || providerOutputs.length > 0;

    const emitToolParts = async (): Promise<boolean> => {
      if (hasToolCallChunks) {
        if (!(await processToolCallChunks(toolCallChunks, namespace, nsState))) return false;
      } else if (hasToolCalls) {
        for (const item of toolCalls) {
          if (!isObject(item)) continue;
          const rawToolCall = item as WireToolCall;
          const name = nonEmptyString(rawToolCall.name) ?? "";
          const id = nonEmptyString(rawToolCall.id) ?? createId();
          if (!name && !toolCallsById.has(id)) continue;
          if (
            !(await processCompleteToolCall(
              { id, name, args: rawToolCall.args, endImmediately: true },
              namespace,
              nsState,
            ))
          ) {
            return false;
          }
        }
      }

      if (contentToolBlocks.length > 0) {
        const chunkLikeBlocks: unknown[] = [];
        for (const block of contentToolBlocks) {
          const type = String(block.type);
          if (type === "tool_call_chunk" || type === "server_tool_call_chunk") {
            chunkLikeBlocks.push(block);
            continue;
          }
          const name = nonEmptyString(block.name) ?? "";
          const id = nonEmptyString(block.id) ?? createId();
          if (!name && !toolCallsById.has(id)) continue;
          if (
            !(await processCompleteToolCall(
              { id, name, args: block.args, endImmediately: true },
              namespace,
              nsState,
            ))
          ) {
            return false;
          }
        }
        if (chunkLikeBlocks.length > 0) {
          if (!(await processToolCallChunks(chunkLikeBlocks, namespace, nsState))) return false;
        }
      }

      // If a provider tool output arrived on a non-streamed message whose call was
      // only reported in response_metadata.output, start/close the call before its result.
      for (const call of providerCalls) {
        if (toolCallsById.has(call.callId)) continue;
        if (
          !(await processCompleteToolCall(
            { id: call.callId, name: call.name, args: call.args, endImmediately: true },
            namespace,
            nsState,
          ))
        ) {
          return false;
        }
      }

      return true;
    };

    if (!hasInlineToolResults) {
      if (textContent.length > 0) {
        if (!(await emitTextDelta(namespace, candidateBaseId, textContent))) return false;
      }
      return emitToolParts();
    }

    if (!(await emitToolParts())) return false;

    for (const result of [...providerOutputs, ...serverResultBlocks]) {
      if (!(await emitToolResult(result))) return false;
      nsState.segmentClosedAfterTool = true;
      nsState.sawTools = false;
    }

    if (textContent.length > 0) {
      return emitTextDelta(namespace, candidateBaseId, textContent);
    }

    return true;
  };

  const processToolMessage = async (msg: WireMessage, namespace: string): Promise<boolean> => {
    const toolCallId = nonEmptyString(msg.tool_call_id);
    if (!toolCallId || emittedToolResultIds.has(toolCallId)) return true;

    const nsState = getNamespaceState(namespace);
    const content = serializeToolOutput(msg.content);
    const isError = msg.status === "error";

    if (
      !(await emitToolResult({
        toolCallId,
        content,
        messageId: nonEmptyString(msg.id),
        isError,
      }))
    ) {
      return false;
    }

    nsState.toolCallsByIndex.clear();
    nsState.sawTools = false;
    nsState.segmentClosedAfterTool = true;
    nsState.lastWireMessageId = null;
    nsState.currentStep = undefined;
    nsState.fallbackMessageId = createId();
    return true;
  };

  const processUpdates = (data: unknown, namespace: string) => {
    if (!isObject(data)) return;
    const updates = data as WireUpdatesPayload;
    if (!("__interrupt__" in updates)) return;
    const rawInterrupts = normalizeInterruptPayload(updates.__interrupt__, namespace);
    for (const { dedupKey, interrupt } of rawInterrupts) {
      if (seenInterruptKeys.has(dedupKey)) continue;
      seenInterruptKeys.add(dedupKey);
      interrupts.push(interrupt);
    }
  };

  const finish = async (): Promise<void> => {
    if (terminated) return;
    if (!activeRunId) {
      throw new Error("LangGraph stream ended without run metadata");
    }
    terminated = true;
    if (!(await closeOpenStreams())) return;

    await emit({
      type: EventType.RUN_FINISHED,
      threadId,
      runId: activeRunId,
      ...(interrupts.length > 0
        ? {
            outcome: {
              type: "interrupt" as const,
              interrupts,
            },
          }
        : {}),
    });
  };

  const processBlock = async (block: string): Promise<boolean> => {
    const parsed = parseSSEBlock(block);
    if (!parsed.event && !parsed.data) return false;

    const { mode, namespace } = parseEventName(parsed.event);

    if (mode === "end") {
      await finish();
      return true;
    }

    if (!parsed.data) return false;
    const payload = safeParseJSON(parsed.data);
    if (payload === undefined) return false;

    if (mode === "metadata") {
      const runId = isObject(payload)
        ? nonEmptyString((payload as WireMetadataPayload).run_id)
        : undefined;
      if (!runId) {
        throw new Error("LangGraph metadata event returned no run id");
      }
      if (!activeRunId) {
        activeRunId = runId;
        if (!(await emit({ type: EventType.RUN_STARTED, threadId, runId }))) return true;
      }
      return false;
    }

    if (mode === "error") {
      terminated = true;
      if (!(await closeOpenStreams())) return true;
      const err = parseErrorPayload(payload);
      await emit(
        debug
          ? {
              type: EventType.RUN_ERROR,
              message: err.message,
              ...(err.code ? { code: err.code } : {}),
            }
          : {
              type: EventType.RUN_ERROR,
              message: "LangGraph run failed",
            },
      );
      return true;
    }

    if (mode === "updates") {
      processUpdates(payload, namespace);
      return false;
    }

    if (mode === "messages" || mode === "messages-tuple") {
      const rawMsg = Array.isArray(payload) ? payload[0] : payload;
      const rawMeta = Array.isArray(payload) && isObject(payload[1]) ? payload[1] : undefined;
      if (!isObject(rawMsg)) return false;
      const msg = rawMsg as WireMessage;
      const meta = rawMeta as WireMessageMeta | undefined;
      if (typeof msg.type !== "string") return false;

      if (isToolMessageType(msg.type)) {
        return !(await processToolMessage(msg, namespace));
      }
      if (isAIMessageType(msg.type)) {
        return !(await processAIMessage(msg, meta, namespace));
      }
    }

    return false;
  };

  return {
    processBlock,
    finish,
    closeOpenStreams,
    hasTerminated: () => terminated,
  };
}

async function deleteThread(
  baseUrl: string,
  threadId: string,
  headers: HeadersInit,
): Promise<void> {
  const cleanupAbort = new AbortController();
  const timeout = setTimeout(() => cleanupAbort.abort(), THREAD_CLEANUP_TIMEOUT_MS);
  try {
    await fetch(`${baseUrl}/threads/${threadId}`, {
      method: "DELETE",
      headers,
      signal: cleanupAbort.signal,
    });
  } catch {
    // Cleanup is best-effort and must not replace the run's terminal event.
  } finally {
    clearTimeout(timeout);
  }
}

async function getAssistantHint(
  baseUrl: string,
  headers: HeadersInit,
  assistantId: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    const response = await fetch(`${baseUrl}/assistants/search`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
      signal,
    });
    if (!response.ok) return undefined;

    const assistants = (await response.json()) as Array<{
      assistant_id?: string;
      graph_id?: string;
      name?: string | null;
    }>;
    const registered = assistants
      .map((assistant) => assistant.graph_id ?? assistant.name ?? assistant.assistant_id)
      .filter((value): value is string => Boolean(value));

    if (!registered.length) return undefined;
    return `Configured assistant "${assistantId}" is not registered on this LangGraph server; available graph ids: ${registered.join(", ")}`;
  } catch {
    return undefined;
  }
}

function buildHeaders(apiKey?: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (apiKey) headers["x-api-key"] = apiKey;
  return headers;
}

function splitSSEBlocks(buffer: string): { blocks: string[]; remainder: string } {
  const blocks = buffer.split(/\r?\n\r?\n|\r\r/);
  return { blocks: blocks.slice(0, -1), remainder: blocks.at(-1) ?? "" };
}

function parseSSEBlock(block: string): SSEEvent {
  let event = "";
  const dataLines: string[] = [];

  for (const line of block.split(/\r\n|\r|\n/)) {
    if (line.startsWith("event:")) {
      event = stripSSEFieldPrefix(line.slice(6)).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(stripSSEFieldPrefix(line.slice(5)));
    }
  }

  return { event, data: dataLines.join("\n") };
}

function stripSSEFieldPrefix(value: string): string {
  return value.startsWith(" ") ? value.slice(1) : value;
}

function parseEventName(rawEvent: string): { mode: string; namespace: string } {
  const separatorIndex = rawEvent.indexOf("|");
  if (separatorIndex === -1) {
    return { mode: rawEvent, namespace: "" };
  }
  return {
    mode: rawEvent.slice(0, separatorIndex),
    namespace: rawEvent.slice(separatorIndex + 1),
  };
}

function extractTextContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  let text = "";
  for (const item of content) {
    if (!isObject(item)) continue;
    const block = item as WireContentBlock;
    if (block.type === "text" && typeof block.text === "string") {
      text += block.text;
    }
  }
  return text;
}

function extractServerToolResultBlocks(contentBlocks: unknown[]): NormalizedToolResult[] {
  const results: NormalizedToolResult[] = [];
  for (const item of contentBlocks) {
    if (!isObject(item)) continue;
    const block = item as WireContentBlock;
    if (typeof block.type !== "string" || !SERVER_TOOL_RESULT_BLOCK_TYPES.has(block.type)) {
      continue;
    }

    const toolCallId = nonEmptyString(block.toolCallId) ?? nonEmptyString(block.tool_call_id);
    if (!toolCallId) continue;

    results.push({
      toolCallId,
      content: serializeToolOutput(block.output),
      isError: block.status === "error",
    });
  }
  return results;
}

function extractProviderFunctionCalls(
  responseMetadata: unknown,
): Array<{ callId: string; name: string; args: unknown }> {
  if (!isObject(responseMetadata)) return [];
  const metadata = responseMetadata as WireResponseMetadata;
  if (!Array.isArray(metadata.output)) return [];

  const calls: Array<{ callId: string; name: string; args: unknown }> = [];
  for (const rawItem of metadata.output) {
    if (!isObject(rawItem)) continue;
    const item = rawItem as WireProviderOutputItem;
    if (item.type !== "function_call") continue;
    const callId = nonEmptyString(item.call_id);
    const name = nonEmptyString(item.name);
    if (!callId || !name) continue;
    calls.push({ callId, name, args: item.arguments ?? "" });
  }
  return calls;
}

function extractProviderFunctionCallOutputs(responseMetadata: unknown): NormalizedToolResult[] {
  if (!isObject(responseMetadata)) return [];
  const metadata = responseMetadata as WireResponseMetadata;
  if (!Array.isArray(metadata.output)) return [];

  const results: NormalizedToolResult[] = [];
  for (const rawItem of metadata.output) {
    if (!isObject(rawItem)) continue;
    const item = rawItem as WireProviderOutputItem;
    if (item.type !== "function_call_output") continue;
    const toolCallId = nonEmptyString(item.call_id);
    if (!toolCallId) continue;

    results.push({
      toolCallId,
      content: serializeToolOutput(item.output),
      messageId: nonEmptyString(item.id),
      isError: item.status === "failed" || item.status === "error",
    });
  }
  return results;
}

function normalizeInterruptPayload(
  raw: unknown,
  namespace: string,
): Array<{ dedupKey: string; interrupt: Interrupt }> {
  if (raw == null) return [];
  const entries = Array.isArray(raw) ? raw : [raw];
  const normalized: Array<{ dedupKey: string; interrupt: Interrupt }> = [];

  for (const rawEntry of entries) {
    if (rawEntry == null) continue;

    if (!isObject(rawEntry)) {
      const message = typeof rawEntry === "string" ? rawEntry : serializeToolOutput(rawEntry);
      normalized.push({
        dedupKey: `anon:${message}`,
        interrupt: {
          id: createId(),
          reason: "interrupt",
          ...(message ? { message } : {}),
          metadata: {
            value: rawEntry,
            ...(namespace ? { namespace } : {}),
          },
        },
      });
      continue;
    }

    const entry = rawEntry as WireInterruptEntry;
    const explicitId = nonEmptyString(entry.id);
    const valueRecord = isObject(entry.value) ? (entry.value as WireInterruptValue) : undefined;
    const reason =
      nonEmptyString(valueRecord?.reason) ?? nonEmptyString(entry.reason) ?? "interrupt";
    const message =
      (typeof entry.value === "string" ? nonEmptyString(entry.value) : undefined) ??
      nonEmptyString(valueRecord?.message) ??
      nonEmptyString(entry.message);
    const toolCallId =
      nonEmptyString(valueRecord?.toolCallId) ??
      nonEmptyString(valueRecord?.tool_call_id) ??
      nonEmptyString(entry.toolCallId) ??
      nonEmptyString(entry.tool_call_id);

    const metadata: Record<string, unknown> = {};
    if (entry.value !== undefined) metadata["value"] = entry.value;
    if (typeof entry.resumable === "boolean") metadata["resumable"] = entry.resumable;
    if (typeof entry.when === "string") metadata["when"] = entry.when;
    if (Array.isArray(entry.ns)) metadata["ns"] = entry.ns;
    if (namespace) metadata["namespace"] = namespace;

    const dedupKey = explicitId ?? `anon:${serializeToolOutput(entry.value ?? entry)}`;

    normalized.push({
      dedupKey,
      interrupt: {
        id: explicitId ?? createId(),
        reason,
        ...(message ? { message } : {}),
        ...(toolCallId ? { toolCallId } : {}),
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      },
    });
  }

  return normalized;
}

function parseErrorPayload(data: unknown): { message: string; code?: string } {
  if (typeof data === "string" && data.length > 0) {
    return { message: data };
  }
  if (isObject(data)) {
    const err = data as WireErrorPayload;
    const code = nonEmptyString(err.error);
    const message = nonEmptyString(err.message) ?? code ?? "LangGraph run failed";
    return code ? { message, code } : { message };
  }
  return { message: "LangGraph run failed" };
}

function serializeToolOutput(output: unknown): string {
  if (typeof output === "string") return output;
  if (output === undefined || output === null) return "";

  try {
    return JSON.stringify(output) ?? String(output);
  } catch {
    return String(output);
  }
}

function serializeArgs(args: unknown): string {
  if (typeof args === "string") return args;
  if (args === undefined || args === null) return "";

  try {
    return JSON.stringify(args) ?? "";
  } catch {
    return String(args);
  }
}

function isAIMessageType(type: string): boolean {
  return type === "ai" || type === "AIMessage" || type === "AIMessageChunk";
}

function isToolMessageType(type: string): boolean {
  return type === "tool" || type === "ToolMessage" || type === "ToolMessageChunk";
}

function safeParseJSON(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
