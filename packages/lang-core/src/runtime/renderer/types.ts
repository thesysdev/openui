/** The renderer runtime's public types (implementation in runtime.ts). */
import type { Library } from "../../library";
import type { ActionEvent, ElementNode, OpenUIError, ParseResult } from "../../parser/types";
import type { EvaluationContext } from "../evaluator";
import type { QueryManager } from "../queryManager";
import type { Store } from "../store";
import type { TriggerAction } from "./actions";
import type { RenderFailure } from "./errors";
import type { DefaultValueRequest } from "./state";
import type { ToolProviderInput } from "./tools";

/** What one message's runtime is created with. Getters are read live. */
export interface RendererOptions {
  /** Fixed for the runtime's life: a new library needs a new runtime. */
  library: Library<any, any>;
  /** Restored state (`$`-keys are bindings, other keys forms); re-applied when its content changes. */
  initialState?: () => Record<string, unknown> | undefined;
  /** The app's tool provider; switching to or from null builds a new query manager. */
  toolProvider?: () => ToolProviderInput | undefined;
  /** The app's callbacks, read on every call. */
  callbacks?: () => RendererCallbacks;
  /** False: publish no stream events on `@openuidev/observability` (devtools, cloud). Default true. */
  publishObservability?: () => boolean | undefined;
}

export interface RendererCallbacks {
  onAction?(event: ActionEvent): void;
  onStateUpdate?(state: Record<string, unknown>): void;
  /** Current errors; `[]` once they clear. Without it, one console.error. */
  onError?(errors: OpenUIError[]): void;
  /** The raw (unevaluated) parse result, once per new result. */
  onParseResult?(result: ParseResult | null): void;
}

/** What components read. Keeps its identity while text streams in. */
export interface RendererView {
  /** Streaming, or a framed response not complete yet: components disable interactions. */
  readonly isStreaming: boolean;
  readonly store: Store;
  readonly queryManager: QueryManager;
  readonly evaluationContext: EvaluationContext;
  readonly triggerAction: TriggerAction;
  readonly getFieldValue: (formName: string | undefined, name: string) => unknown;
  readonly setFieldValue: (
    formName: string | undefined,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean,
  ) => void;
  /** Persist a component's default (call from an effect when its inputs change); gated inside. */
  readonly applyDefault: (request: DefaultValueRequest) => void;
}

/** What the renderer draws. */
export interface RendererTree {
  readonly root: ElementNode | null;
  /** A query is waiting for generation or fetching. */
  readonly isQueryLoading: boolean;
  /** Failed queries: their fallback values must not be shown as current data. */
  readonly queryErrors: OpenUIError[];
  /** The program has a Query, so there is something to refresh. */
  readonly hasQueries: boolean;
}

export interface RendererRuntime {
  /**
   * Memoized: returns the same objects while nothing changed; commit() acts on the latest render.
   * Read in a tracked scope.
   */
  render(response: string | null, isStreaming: boolean): { view: RendererView; tree: RendererTree };
  /**
   * Client only: attach queries, listen to the store, commit. Before the first render it commits
   * nothing; the first commit() after render does, and only then listens for onStateUpdate.
   */
  mount(): void;
  /** After each render: sync state, queries, mutations, errors, parse result. Keyed; repeats are no-ops. */
  commit(): void;
  /** Release the store listeners and the query manager. */
  unmount(): void;
  /** Store and query notifications: render again. */
  subscribe(listener: () => void): () => void;
  /** Refetch the failed queries. */
  retry(): void;
  /** Refetch every query, unless one is still loading. */
  refresh(): void;
  /** The current raw parse result (for action handlers). */
  getParseResult(): ParseResult | null;
  /** A boundary's render failure, or null when it rendered. Ignored while streaming. */
  setRenderError(owner: object, failure: RenderFailure | null): void;
  /** Server render only: deliver onParseResult and onError for the last render. */
  reportOnServer(): void;
}
