/** The renderer runtime's public interfaces (implementation in runtime.ts). */
import type { Library } from "../../library";
import type { ActionEvent, ElementNode, OpenUIError, ParseResult } from "../../parser/types";
import type { EvaluationContext } from "../evaluator";
import type { QueryManager } from "../queryManager";
import type { Store } from "../store";
import type { TriggerAction } from "./actions";
import type { DefaultValueRequest, GetFieldValue, SetFieldValue } from "./state";
import type { ToolProviderInput } from "./tools";

/** What a message renders: the props a Renderer receives. */
export interface RendererInputs {
  /** Raw response: openui-lang code, or a stored message with protocol markers. */
  response: string | null;
  /** Whether the LLM is still streaming this response. */
  isStreaming: boolean;
  library: Library<any, any>;
  /** State restored from a previous session: `$`-keys are bindings, other keys forms. */
  initialState?: Record<string, any>;
  toolProvider?: ToolProviderInput;
}

/** The app's callbacks. Read live on every call, so a new function never re-creates anything. */
export interface RendererCallbacks {
  onAction?(event: ActionEvent): void;
  onStateUpdate?(state: Record<string, unknown>): void;
  onError?(errors: OpenUIError[]): void;
  /** The raw (unevaluated) parse result, once per new result. */
  onParseResult?(result: ParseResult | null): void;
}

/** Everything a view reads for one message, derived from its inputs. */
export interface RendererView {
  /** The program: the response without protocol markers. */
  readonly program: string;
  readonly result: ParseResult | null;
  readonly parseError: OpenUIError | null;
  /**
   * What components see as streaming: the input is streaming, or a framed response is not complete
   * yet. Components disable interactions on it.
   */
  readonly isStreaming: boolean;
  /**
   * The `isStreaming` input as given. The runtime gates error reports on it; components read
   * `isStreaming`.
   */
  readonly inputStreaming: boolean;
  readonly bundleBlocked: boolean;
  readonly library: Library<any, any>;
  readonly initialState: Record<string, any> | undefined;
  readonly store: Store;
  readonly queryManager: QueryManager;
  readonly evaluationContext: EvaluationContext;
  readonly scriptDeps: (toolName: string) => Record<string, unknown> | undefined;
  readonly triggerAction: TriggerAction;
  readonly getFieldValue: GetFieldValue;
  readonly setFieldValue: SetFieldValue;
  /** The set-default rule (call from an effect whenever its inputs change); the gate is inside. */
  readonly applyDefault: (request: DefaultValueRequest) => void;
  /** The current raw parse result. A function, so it never changes identity. */
  readonly getParseResult: () => ParseResult | null;
  /** Refetch the failed queries (reads the current query errors). */
  readonly retryQueries: () => void;
}

/** The evaluated message. */
export interface RendererTree {
  root: ElementNode | null;
  /** The parse result with its root evaluated. */
  result: ParseResult | null;
  /** Errors from the last prop evaluation. */
  runtimeErrors: OpenUIError[];
  /** Whether any query is waiting for generation or fetching. */
  isQueryLoading: boolean;
  /** Failed queries whose fallback values must not be shown as current data. */
  queryErrors: OpenUIError[];
}

/** The port-facing runtime. */
export interface RendererRuntime {
  /** Pure for ports: no store write, no notification. */
  derive(inputs: RendererInputs): RendererView;
  /** Memoized on (result, context, library, store and query snapshots). */
  evaluate(view: RendererView): RendererTree;
  /** Client only: attach the query manager, listen to the store, then commit. */
  mount(view: RendererView): void;
  /** Keyed and idempotent: every step runs only when its inputs changed. */
  commit(view: RendererView): void;
  /** Release what the message holds. */
  unmount(): void;
  /**
   * Server rendering only (nothing is mounted): calls `onParseResult` with `view`'s parse result
   * and reports its errors to `onError`. Call it once per server render, in a port whose 0.4
   * server render called those callbacks (vue-lang, angular-lang).
   */
  reportOnServer(view: RendererView): void;
  /** Store and query notifications (not errors). */
  subscribe(listener: () => void): () => void;
  epoch(): number;
  /** Ignored while streaming. Without an owner, the error is reported once. */
  reportRenderError(error: OpenUIError, owner?: object): void;
  clearRenderError(owner: object): void;
}
