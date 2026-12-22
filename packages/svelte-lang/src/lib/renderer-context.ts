import type { ElementNode, OpenUIError } from "@openuidev/lang-core";
import { getContext, setContext, type Snippet } from "svelte";

export interface RendererQueryState {
  /** Whether any query is waiting for generation or fetching data. */
  readonly isLoading: boolean;
  readonly errors: OpenUIError[];
  /** Runs the failed queries again. */
  retry: () => void;
  /** Runs every query again, unless one is still loading. Undefined without a Query. */
  readonly refresh?: () => void;
  readonly isRetrying: boolean;
}

/** What the Renderer slots read; the fields are live getters. */
export interface RendererContextValue {
  readonly root: ElementNode | null;
  readonly query: RendererQueryState;
  readonly queryLoader?: Snippet;
}

const RENDERER_CONTEXT_KEY = Symbol("openui-renderer");

export function setRendererContext(value: RendererContextValue): void {
  setContext(RENDERER_CONTEXT_KEY, value);
}

export function getRendererContext(): RendererContextValue {
  const context = getContext<RendererContextValue | undefined>(RENDERER_CONTEXT_KEY);
  if (!context) {
    throw new Error("Renderer slots must be used within RendererRoot or Renderer.");
  }
  return context;
}

/** Query loading, failures, retry and refresh of the nearest Renderer root (live getters). */
export function getRendererQuery(): RendererQueryState {
  return getRendererContext().query;
}
