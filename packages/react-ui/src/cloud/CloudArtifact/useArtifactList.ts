"use client";

import { useArtifactStorage, type ArtifactSummary } from "@openuidev/react-headless";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cacheFor } from "./artifactCache";

export interface ArtifactListFilter {
  /** Only these kinds of artifact, such as `"dashboard"`. */
  kind?: string | string[];
  /** Only artifacts whose name contains this, ignoring case. */
  name?: string;
  /** Only pinned (`true`) or unpinned (`false`) artifacts. Each user has their own pins. */
  pinned?: boolean;
  /** Only the user's own artifacts (`true`), or only those shared with them (`false`). Default: both. */
  isOwner?: boolean;
  /** Page size. */
  limit?: number;
  /** @deprecated Use `kind`. */
  type?: string | string[];
  /** @deprecated Use `name`. */
  search?: string;
}

/** One artifact in a list, with the same field names as the server SDK. */
export interface ArtifactListItem extends Omit<ArtifactSummary, "title" | "type" | "threadId"> {
  /** Its name; its id when it has none. */
  name: string;
  /** What it is, such as `"dashboard"`. */
  kind: string;
  /** The conversation it was made in, if any. */
  conversationId?: string;
  /** @deprecated Use `name`. */
  title: string;
  /** @deprecated Use `kind`. */
  type: string;
  /** @deprecated Use `conversationId`. */
  threadId: string;
}

export interface UseArtifactListOptions {
  filter?: ArtifactListFilter;
}

export interface ArtifactListState {
  /** The artifacts loaded so far, newest first. */
  artifacts: ArtifactListItem[];
  isLoading: boolean;
  error: Error | null;
  /** Whether there are more to load. */
  hasMore: boolean;
  loadMore: () => void;
  /** Loads the list again from the first page. */
  refresh: () => void;
}

const NO_STORAGE = new Error(
  "No artifact storage is configured: wrap your app in <OpenUICloudProvider>.",
);
const noopSubscribe = () => () => {};
const zero = () => 0;

// One item per cached summary, so an unchanged artifact keeps its identity between renders.
const items = new WeakMap<ArtifactSummary, ArtifactListItem>();
function toListItem(summary: ArtifactSummary): ArtifactListItem {
  let item = items.get(summary);
  if (!item) {
    item = {
      ...summary,
      name: summary.title,
      kind: summary.type,
      ...(summary.threadId && { conversationId: summary.threadId }),
    };
    items.set(summary, item);
  }
  return item;
}

/**
 * Lists the user's artifacts in OpenUI Cloud, and those shared with them, page by page. Every list and
 * renderer on the same storage shares one cache, so a pin, rename or delete
 * from `useArtifactPin`, `useArtifactUpdate` or `useArtifactDelete` shows here at once.
 *
 * @category Hooks
 */
export function useArtifactList({ filter }: UseArtifactListOptions = {}): ArtifactListState {
  const storage = useArtifactStorage();
  const cache = useMemo(() => (storage ? cacheFor(storage) : null), [storage]);
  const version = useSyncExternalStore(
    cache?.subscribe ?? noopSubscribe,
    cache?.getVersion ?? zero,
    zero,
  );

  const kinds = filter?.kind ?? filter?.type;
  const typeKey = kinds === undefined ? undefined : [kinds].flat().join(" ");
  const search = filter?.name ?? filter?.search;
  const { pinned, isOwner, limit } = filter ?? {};

  const [ids, setIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(Boolean(storage));
  const [error, setError] = useState<Error | null>(storage ? null : NO_STORAGE);
  const [reloads, setReloads] = useState(0);
  // Responses for an older filter are dropped.
  const requestRef = useRef(0);

  const load = useCallback(
    async (after: string | undefined) => {
      if (!storage || !cache) return;
      const request = ++requestRef.current;
      const listedAt = cache.listStarted();
      setIsLoading(true);
      setError(null);
      try {
        const page = await storage.list({
          ...(typeKey !== undefined && { type: typeKey.split(" ") }),
          ...(pinned !== undefined && { pinned }),
          ...(isOwner !== undefined && { isOwner }),
          ...(search && { name: search }),
          ...(limit !== undefined && { limit }),
          ...(after !== undefined && { cursor: after }),
        });
        if (request !== requestRef.current) return;
        cache.put(page.artifacts, listedAt);
        const pageIds = page.artifacts.map((artifact) => artifact.id);
        setIds((current) => (after === undefined ? pageIds : [...current, ...pageIds]));
        setCursor(page.nextCursor);
      } catch (cause) {
        if (request !== requestRef.current) return;
        setError(cause instanceof Error ? cause : new Error(String(cause)));
      } finally {
        if (request === requestRef.current) setIsLoading(false);
      }
    },
    [storage, cache, typeKey, pinned, isOwner, search, limit],
  );

  useEffect(() => {
    if (!storage) {
      setError(NO_STORAGE);
      setIsLoading(false);
      return;
    }
    setIds([]);
    setCursor(undefined);
    void load(undefined);
  }, [storage, load, reloads]);

  const loadMore = useCallback(() => {
    if (cursor !== undefined && !isLoading) void load(cursor);
  }, [cursor, isLoading, load]);
  const refresh = useCallback(() => setReloads((count) => count + 1), []);
  // A renderer that opens an artifact no list has, such as one the chat just made, calls it.
  useEffect(() => cache?.addList(refresh), [cache, refresh]);

  // Read through the cache, so pins and deletes from anywhere show here too.
  const artifacts = useMemo(() => {
    if (!cache) return [];
    const query = search?.toLowerCase();
    const matches = (summary: ArtifactSummary) =>
      (pinned === undefined || Boolean(summary.pinned) === pinned) &&
      // A storage that doesn't say who owns an artifact keeps it.
      (isOwner === undefined || (summary.isOwner ?? isOwner) === isOwner) &&
      (typeKey === undefined || typeKey.split(" ").includes(summary.type)) &&
      (!query || summary.title.toLowerCase().includes(query));
    const listed = ids.flatMap((id) => {
      const summary = cache.get(id);
      return summary && !cache.isDeleted(id) && matches(summary) ? [summary] : [];
    });
    // A pin elsewhere can add an artifact this list didn't load: show it first.
    const loaded = new Set(ids);
    const joined =
      pinned === undefined
        ? []
        : cache.all().filter((summary) => !loaded.has(summary.id) && matches(summary));
    return [...joined, ...listed].map(toListItem);
    // `version` changes whenever the cache does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, cache, pinned, isOwner, typeKey, search, version]);

  return {
    artifacts,
    isLoading,
    error,
    hasMore: cursor !== undefined,
    loadMore,
    refresh,
  };
}
