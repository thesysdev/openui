"use client";

import {
  createInterpreterToolProvider,
  useArtifactPollInterval,
  useArtifactStorage,
  useArtifactStream,
  type ArtifactSummary,
  type Interpreter,
} from "@openuidev/react-headless";
import {
  readSourceTarget,
  type DataSourceQuery,
  type McpClientLike,
  type OpenUIError,
  type SourceTarget,
} from "@openuidev/react-lang";
import clsx from "clsx";
import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { shallow } from "zustand/shallow";
import { cacheFor, type ArtifactCache } from "./artifactCache";
import { parseArtifactReference } from "./artifactReference";
import { names, styles } from "./cloudArtifact.styles";
import {
  anchorOf,
  ContentConfigContext,
  createSourcesStore,
  MENU,
  POPOVER,
  ProvenanceContext,
  RendererStateContext,
  type ArtifactRendererState,
  type ContentConfig,
  type MenuState,
  type PopoverState,
  type ProvenanceContextValue,
} from "./contexts";
import { failedCallOf, type ArtifactError } from "./errors";
import { hasLentTabIndex } from "./focus";
import {
  BOUND,
  boundTarget,
  createInspectMarks,
  findBoundTarget,
  renderedComponents,
} from "./inspectMarks";
import {
  Chrome,
  ChromeActions,
  ChromeLoader,
  ChromeTitle,
  CloseButton,
  Content,
  EditedNotice,
  Error as ErrorSlot,
  Loading,
  Pending,
  Preview,
  PreviewDescription,
  PreviewError,
  PreviewLoader,
  PreviewTitle,
  Provenance,
  ProvenanceToggle,
  RefreshButton,
  RegionProvider,
} from "./slots";
import { useQueryResultCache } from "./useQueryResultCache";

/** Props every artifact renderer takes. */
export interface ArtifactRendererBaseProps {
  /**
   * The tool's result, unchanged. The renderer reads the artifact from it.
   *
   * Without `response`, `id` or `content`, the renderer is pending: the tool call that makes the
   * artifact is still running, and the `Pending` slot shows. It keeps showing while a dashboard is
   * built, until it starts writing. Unmount it if the call ends without a result.
   */
  response?: string | null;
  /** Instead of `response`, the artifact's id. */
  id?: string;
  /** The artifact's saved content, if you keep artifacts in your own storage. */
  content?: string;
  /**
   * `true` (default): a preview card that opens the artifact. `false`: standalone, inline,
   * framed by the `Chrome` you pass, or with no frame without one.
   */
  preview?: boolean;
  /** The element the artifact opens in, such as a side panel. Omit to open it under the card. */
  renderInHtmlElement?: HTMLElement | null;
  /** Controlled open state. Without it, the renderer manages it. */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Start open, when the renderer manages the open state. */
  defaultOpen?: boolean;
  /** Added to the artifact's root element. */
  className?: string;
  /** Receives the artifact's error, if any, with `Renderer`'s own. */
  onError?: (errors: Array<OpenUIError | ArtifactError>) => void;
  /** Buttons in the open artifact's bar, next to its close button. A `Chrome` slot's `actions` win. */
  actions?: ReactNode;
  /**
   * How often the artifact checks for a newer version, a rename or an access change, in ms
   * (at least 3s), while the renderer is open: a standalone one always is, a card once opened.
   * A newer version replaces the one on screen; a deleted or unshared artifact shows an error.
   * Hidden tabs don't check. `false`: never. Default: `OpenUICloudProvider`'s
   * `pollInterval`, else 30s.
   */
  pollInterval?: number | false;
  /** Slots: `Preview` and `Chrome`. */
  children?: ReactNode;
}

/** What a renderer gets to draw the artifact itself. */
export interface RenderContentArgs {
  /** The artifact's program; grows while it streams. `null` before any content arrives. */
  program: string | null;
  isStreaming: boolean;
  /** Runs the artifact's data tools through the interpreter, for `Renderer`'s `toolProvider`. */
  toolProvider?: McpClientLike;
  /** Changes when live data is retried: use it as a `key` to remount and re-run queries. */
  rendererKey: number;
  /** Call when the content mounts: failures from before it are over. */
  onMount: () => void;
  /** Report what re-runs the queries; undefined with nothing to refresh, or on unmount. */
  onRefreshChange: (refresh: (() => void) | undefined) => void;
  /** Report each query's result, by statement. Undefined when results aren't kept. */
  onQueryResult?: (statementId: string, query: DataSourceQuery) => void;
  /** Report errors from rendering; they reach the renderer's `onError`. */
  onError: (errors: OpenUIError[]) => void;
}

export interface ArtifactRendererRootProps extends ArtifactRendererBaseProps {
  interpreter?: Interpreter;
  /** Inspect mode, the Sources split button, popover and All sources menu. Live renderers only. */
  enableProvenance?: boolean;
  renderContent: (args: RenderContentArgs) => ReactNode;
}

const NO_ID_ERROR: ArtifactError = {
  source: "artifact",
  code: "not-found",
  message: "This response doesn’t reference an artifact.",
};
const DELETED_ERROR: ArtifactError = {
  source: "artifact",
  code: "not-found",
  message: "This artifact was deleted.",
};

/** How often a shown artifact checks for changes when neither the renderer nor the provider says. */
const DEFAULT_POLL_INTERVAL = 30_000;

/** A `pollInterval` to use: `false` or a finite number. Anything else (`NaN`, `Infinity`) counts as unset. */
const usableInterval = (value: number | false | undefined) =>
  value === false || Number.isFinite(value) ? value : undefined;

const noopSubscribe = () => () => {};
const notDeleted = () => false;
const notCached = () => undefined;
/** What handles Escape itself, so it shouldn't also step out of Sources. */
const OWNS_ESCAPE =
  "[role=menu], [role=menuitem], [role=listbox], [role=option], [role=dialog], [role=combobox], select";

/** One field of the artifact's cached summary: only a change to that field re-renders. */
function useCachedField<K extends "title" | "isOwner" | "isEditable">(
  cache: ArtifactCache | null,
  id: string | null,
  key: K,
): ArtifactSummary[K] | undefined {
  return useSyncExternalStore(
    cache?.subscribe ?? noopSubscribe,
    () => (cache && id ? cache.get(id)?.[key] : undefined),
    notCached,
  );
}

/** `value`, or the last one while all its fields are the same, so a context value only changes when they do. */
function useShallowStable<T extends object>(value: T): T {
  const ref = useRef(value);
  if (!shallow(ref.current, value)) ref.current = value;
  return ref.current;
}

type Build = "none" | "waiting" | "streaming";

/**
 * Pending while the tool call runs, and on through a dashboard's build until it has content, fails
 * or its stream ends. A build is one that was pending, or whose stream reports a step (a reload
 * mid-build); a saved artifact opening is never pending.
 */
function useBuildPending({
  noResponse,
  hasContent,
  failed,
  isStreaming,
  hasStep,
}: {
  noResponse: boolean;
  hasContent: boolean;
  failed: boolean;
  isStreaming: boolean;
  hasStep: boolean;
}): boolean {
  const [build, setBuild] = useState<Build>("none");
  let next = build;
  if (hasContent || failed) next = "none";
  else if (next === "none" && (noResponse || hasStep)) next = "waiting";
  // Right after the response, the stream hasn't connected yet: wait for it to start.
  if (next === "waiting" && isStreaming) next = "streaming";
  else if (next === "streaming" && !isStreaming) next = "none";
  // During render, so the slot doesn't blink between the response and the stream's first event.
  if (next !== build) setBuild(next);
  return noResponse || next !== "none";
}

/**
 * An edit: the stream running now started while the artifact had content, so a new version is
 * coming in over the one on screen. A new dashboard's stream starts without any.
 */
function useIsEditing(isStreaming: boolean, hasContent: boolean): boolean {
  // Whether the running stream started over content; null between streams.
  const [overContent, setOverContent] = useState<boolean | null>(null);
  const next = isStreaming ? (overContent ?? hasContent) : null;
  // During render, like `useBuildPending`, so the feed doesn't blink as one state hands to the next.
  if (next !== overContent) setOverContent(next);
  return next === true;
}

/** Top-level children: only the first `Preview` and `Chrome` count, as in AgentInterface. */
function extractRegions(children: ReactNode) {
  let preview: ReactElement | undefined;
  let chrome: ReactElement | undefined;
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const slot = child.type === Preview ? "Preview" : child.type === Chrome ? "Chrome" : null;
    if (!slot) return;
    if ((slot === "Preview" ? preview : chrome) !== undefined) {
      console.warn(`[ArtifactRenderer] Multiple <${slot}> slot children — using the first.`);
    } else if (slot === "Preview") preview = child;
    else chrome = child;
  });
  return { preview, chrome };
}

/** The shared renderer: streaming, live data, errors, open state, slots and layout. */
export function ArtifactRendererRoot({
  response,
  id: idProp,
  content,
  preview = true,
  renderInHtmlElement,
  isOpen: isOpenProp,
  onOpenChange,
  defaultOpen = false,
  className,
  actions,
  pollInterval,
  children,
  interpreter,
  onError,
  enableProvenance = false,
  renderContent,
}: ArtifactRendererRootProps) {
  const reference = useMemo(() => parseArtifactReference(response), [response]);
  const id = idProp ?? reference?.id ?? null;
  const ownStorage = content !== undefined;
  // No artifact yet: the tool call that makes it hasn't returned. A response
  // without a reference (even "") is a result, so it's an error instead.
  const noResponse = !idProp && response == null && !ownStorage;

  // ── Open state ──
  const [openState, setOpenState] = useState(defaultOpen);
  const isOpen = isOpenProp ?? openState;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const controlled = isOpenProp !== undefined;
  const setOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setOpenState(next);
      onOpenChangeRef.current?.(next);
    },
    [controlled],
  );
  const open = useCallback(() => setOpen(true), [setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const showsContent = !preview || (isOpen && renderInHtmlElement !== null);

  const appPollInterval = useArtifactPollInterval();
  const stream = useArtifactStream({
    id,
    version: reference?.version,
    content,
    // Only while the renderer is open: a standalone one always is, a card once opened.
    pollInterval:
      (!preview || isOpen) &&
      (usableInterval(pollInterval) ?? usableInterval(appPollInterval) ?? DEFAULT_POLL_INTERVAL),
  });

  // A delete, rename or access change from the lists or another renderer's stream
  // (the cache syncs from every stream) reaches every renderer showing the artifact.
  const storage = useArtifactStorage();
  const cache = storage ? cacheFor(storage) : null;
  const isDeleted = useSyncExternalStore(
    cache?.subscribe ?? noopSubscribe,
    cache && id ? () => cache.isDeleted(id) : notDeleted,
    notDeleted,
  );
  // Standalone, there's no card to say "Stopped", so it reads as deleted.
  const isStopped = preview && !!stream.isStopped;
  useEffect(() => {
    if (isStopped) close();
  }, [isStopped, close]);
  const cachedTitle = useCachedField(cache, id, "title");
  const cachedIsOwner = useCachedField(cache, id, "isOwner");
  const cachedIsEditable = useCachedField(cache, id, "isEditable");
  // An artifact no list has, such as one the chat just made: the lists reload to show it.
  useEffect(() => {
    if (cache && id && !cache.get(id)) cache.refreshLists();
  }, [cache, id]);

  // ── Live data: in-flight calls and failures, from the interpreter ──
  const [inFlight, setInFlight] = useState(0);
  // The first failed query or mutation `Renderer` reports: it knows which calls are still current.
  const [failedCall, setFailedCall] = useState<OpenUIError | null>(null);
  const [rendererKey, setRendererKey] = useState(0);
  const interpreterRef = useRef(interpreter);
  interpreterRef.current = interpreter;
  const requestRef = useRef<{ id: typeof id; version?: string }>({ id });
  requestRef.current = { id, version: stream.version };

  // A call refused because the artifact moved on: the store says whether to run
  // the queries again (once per refused version) or show the error.
  const reportVersionMismatchRef = useRef(stream.reportVersionMismatch);
  reportVersionMismatchRef.current = stream.reportVersionMismatch;
  const rerunForRef = useRef<{ id: typeof id; version: string } | null>(null);
  const remount = useCallback(() => {
    setFailedCall(null);
    setRendererKey((key) => key + 1);
  }, []);

  const toolProvider = useMemo(() => {
    const provider = createInterpreterToolProvider({
      getInterpreter: () => interpreterRef.current,
      getRequest: () => requestRef.current,
      onStart: () => setInFlight((count) => count + 1),
      onSettle: () => setInFlight((count) => Math.max(0, count - 1)),
    });
    const callTool: typeof provider.callTool = async (params) => {
      const { id, version } = requestRef.current;
      const lastRerun = rerunForRef.current;
      try {
        return await provider.callTool(params);
      } catch (error) {
        const report = reportVersionMismatchRef.current;
        const { code } = (error ?? {}) as { code?: unknown };
        const isCurrent = () => id === requestRef.current.id;
        if (code !== "ARTIFACT_VERSION_MISMATCH" || !version || !report || !isCurrent())
          throw error;
        // `Renderer` hears of the refusal only if it is to be shown.
        if ((await report(version)) !== "rerun" || !isCurrent()) throw error;
        const last = rerunForRef.current;
        if (last?.id !== id || last.version !== version) {
          rerunForRef.current = { id, version };
          remount();
        } else if (last === lastRerun) throw error;
        // The queries run again in a new `Renderer`; the one that made this call is gone.
        return new Promise<never>(() => {});
      }
    };
    return { callTool };
  }, [remount]);

  // ── Errors and retry ──
  // The artifact's own error is the stream's, as is, so it keeps its identity
  // across renders. It wins over a failed data tool.
  const artifactError =
    noResponse || isStopped
      ? null
      : !id && !ownStorage
        ? NO_ID_ERROR
        : isDeleted || stream.isStopped
          ? DELETED_ERROR
          : stream.error;
  // Without a program there's no `Renderer`: the failure is the previous artifact's.
  const error = artifactError ?? (stream.program ? failedCall : null);

  const streamRetry = stream.retry;
  const retry = useMemo(() => {
    if (!error) return undefined;
    if (error.code === "network-error") return streamRetry;
    return error === failedCall ? remount : undefined;
  }, [error, failedCall, streamRetry, remount]);

  // ── Refresh: in place, not by `rendererKey`, so filters stay ──
  const [refreshQueries, setRefreshQueries] = useState<(() => void) | undefined>();
  const isLoadingRef = useRef(false);
  const refresh = useMemo(
    () =>
      refreshQueries &&
      (() => {
        if (!isLoadingRef.current) refreshQueries();
      }),
    [refreshQueries],
  );
  const handleRefreshChange = useCallback(
    (next: (() => void) | undefined) => setRefreshQueries(() => next),
    [],
  );
  const handleContentMount = useCallback(() => setFailedCall(null), []);

  // `onError` gets the artifact's errors merged with `Renderer`'s own.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const rendererErrorsRef = useRef<OpenUIError[]>([]);
  const artifactErrorsRef = useRef<ArtifactError[]>([]);
  const handleRendererErrors = useCallback((errors: OpenUIError[]) => {
    rendererErrorsRef.current = errors;
    const failed = failedCallOf(errors);
    setFailedCall((current) =>
      current?.toolName === failed?.toolName && current?.message === failed?.message
        ? current
        : failed,
    );
    onErrorRef.current?.([...artifactErrorsRef.current, ...errors]);
  }, []);
  const reportedErrorRef = useRef<ArtifactError | null>(null);
  // Only the artifact's own error is added: `Renderer` already reports failed
  // data tools to `onError` itself.
  useEffect(() => {
    artifactErrorsRef.current = artifactError ? [artifactError] : [];
    if (artifactError === reportedErrorRef.current) return;
    reportedErrorRef.current = artifactError;
    onErrorRef.current?.([...artifactErrorsRef.current, ...rendererErrorsRef.current]);
  }, [artifactError]);

  // A reopened dashboard shows its last results while its queries run.
  const queryResultCache = useQueryResultCache({ toolProvider, storage, requestRef, showsContent });

  // ── Pending: until the artifact has something to show ──
  const program = isDeleted ? null : stream.program;
  const isPending = useBuildPending({
    noResponse,
    hasContent: !!program,
    failed: isStopped || artifactError !== null,
    isStreaming: stream.isStreaming,
    hasStep: stream.step !== undefined,
  });

  // ── State for useArtifactRenderer() ──
  const isEditing = useIsEditing(stream.isStreaming, !!program);
  const isStreaming = stream.isStreaming;
  const isFetching = inFlight > 0;
  const isLoading = isPending || isStreaming || isFetching;
  isLoadingRef.current = isLoading;
  // A rename from useArtifactUpdate reaches the cache before the stream.
  const name = cachedTitle ?? stream.title ?? reference?.title;
  const state = useShallowStable<ArtifactRendererState>({
    id,
    name,
    title: name,
    isOwner: cachedIsOwner ?? stream.isOwner,
    isEditable: cachedIsEditable ?? stream.isEditable,
    isPending,
    isStreaming,
    isStopped,
    isFetching,
    isLoading,
    step: stream.step,
    isEditing,
    justUpdated: stream.justUpdated,
    error,
    retry,
    refresh,
    isOpen,
    open,
    close,
    preview,
  });
  const contentConfig = useMemo<ContentConfig>(
    () => ({
      isEmpty: !program,
      noun: interpreter ? "dashboard" : undefined,
      render: () =>
        renderContent({
          program,
          isStreaming,
          toolProvider:
            interpreter && !queryResultCache.refreshing ? queryResultCache.toolProvider : undefined,
          rendererKey,
          onMount: handleContentMount,
          onRefreshChange: handleRefreshChange,
          onQueryResult: queryResultCache.onQueryResult,
          onError: handleRendererErrors,
        }),
    }),
    [
      program,
      isStreaming,
      interpreter,
      queryResultCache.refreshing,
      queryResultCache.toolProvider,
      queryResultCache.onQueryResult,
      rendererKey,
      handleContentMount,
      handleRefreshChange,
      handleRendererErrors,
      renderContent,
    ],
  );

  // ── Provenance: inspect mode, the selected component, its popover and the All sources menu ──
  const rootRef = useRef<HTMLDivElement>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [selection, setSelection] = useState<SourceTarget | null>(null);
  // The All sources menu: open on its list, or on one of its sources. Only one Sources surface
  // is open at a time: the menu or the selection's popover.
  const [menu, setMenu] = useState<MenuState | null>(null);
  // The selection's Sources popover: open on its list, or on one of its sources.
  const [popover, setPopover] = useState<PopoverState | null>(null);
  // A popover is always the selection's: with nothing selected, it's closed.
  if (popover && !selection) setPopover(null);
  // The bridge inside `Renderer` writes the program's sources here, for `useArtifactProvenance()`.
  const [sourcesStore] = useState(createSourcesStore);
  const clearSelection = useCallback(() => setSelection(null), []);
  const openAllSources = useCallback(() => {
    // What opened it, for where it sits and where focus goes back.
    const opener = document.activeElement !== document.body ? document.activeElement : null;
    setSelection(null);
    setPopover(null);
    setMenu((current) => current ?? { source: null, opener });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const setMenuSource = useCallback(
    (source: string | null) => setMenu((current) => (current ? { ...current, source } : current)),
    [],
  );
  /** Picks a data-bound component and opens its popover, on its list or on one source. */
  const openPopover = useCallback(
    (target: SourceTarget, source: string | null = null, returnTo: Element | null = null) => {
      setSelection(target);
      setMenu(null);
      setPopover({ source, returnTo });
    },
    [],
  );
  const setPopoverSource = useCallback(
    (source: string | null) =>
      setPopover((current) => (current ? { ...current, source } : current)),
    [],
  );
  const closePopover = useCallback(() => setPopover(null), []);
  // The content can be portaled into `renderInHtmlElement`, outside the root.
  const contentAreas = useCallback(
    () => [rootRef.current, renderInHtmlElement].filter((area): area is HTMLElement => !!area),
    [renderInHtmlElement],
  );
  const renderedIds = useCallback(
    () => renderedComponents(contentAreas(), rootRef.current),
    [contentAreas],
  );
  // A Used by link finds its component on the page itself: outside inspect mode nothing is marked.
  const openUsedBy = useCallback(
    (id: string, source: string) => {
      const target = findBoundTarget(contentAreas(), rootRef.current, sourcesStore.get(), id);
      if (!target) return;
      target.element.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      // Outside inspect mode the component takes no focus: it goes back to what opened the menu.
      openPopover(target, source, menu?.opener ?? null);
    },
    [contentAreas, sourcesStore, openPopover, menu],
  );
  // Focus goes to the Sources toggle, else nowhere: an item that holds it once inspect mode ends
  // would keep the page's focus ring, with nothing to take it off.
  const focusToggle = useCallback(() => {
    const toggle = [rootRef.current, renderInHtmlElement]
      .map((area) => area?.querySelector<HTMLElement>(`.${names.provenanceToggle}`))
      .find((element) => !!element);
    if (toggle) toggle.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [renderInHtmlElement]);
  // Leaving inspect mode leaves nothing behind: no popover, no selection, and no focus on what
  // only inspect mode made focusable or picked. Entering it closes the menu.
  const setInspecting = useCallback(
    (on: boolean) => {
      setIsInspecting(on);
      if (on) {
        setMenu(null);
        return;
      }
      setPopover(null);
      setSelection(null);
      const focused = document.activeElement;
      if (
        focused &&
        (focused.hasAttribute(BOUND) ||
          hasLentTabIndex(focused) ||
          (focused.hasAttribute("data-openui-selected") &&
            [rootRef.current, renderInHtmlElement].some((area) => area?.contains(focused))))
      ) {
        focusToggle();
      }
    },
    [renderInHtmlElement, focusToggle],
  );
  const isPopoverOpen = popover !== null && selection !== null;
  const isAllSourcesOpen = menu !== null;
  const provenance = useMemo<ProvenanceContextValue | null>(
    () =>
      enableProvenance
        ? {
            isInspecting,
            setInspecting,
            selection,
            clearSelection,
            isPopoverOpen,
            isAllSourcesOpen,
            openAllSources,
            internal: {
              sourcesStore,
              menu,
              setMenuSource,
              closeMenu,
              openUsedBy,
              renderedIds,
              focusToggle,
              popover,
              setPopoverSource,
              closePopover,
            },
          }
        : null,
    [
      enableProvenance,
      isInspecting,
      setInspecting,
      selection,
      clearSelection,
      isPopoverOpen,
      isAllSourcesOpen,
      openAllSources,
      menu,
      setMenuSource,
      closeMenu,
      openUsedBy,
      renderedIds,
      focusToggle,
      sourcesStore,
      popover,
      setPopoverSource,
      closePopover,
    ],
  );
  const inspecting = enableProvenance && isInspecting;
  // While inspecting, the dashboard stays still: buttons, links, inputs and menus (some open on
  // pointer down) don't act. A click on an outlined component picks it; anywhere else, nothing.
  const onInspectCapture = useCallback(
    (event: SyntheticEvent) => {
      if (!inspecting) return;
      // Touch keeps scrolling: a tap still selects on its click.
      if (
        event.type === "pointerdown" &&
        (event.nativeEvent as PointerEvent).pointerType !== "mouse"
      ) {
        return;
      }
      // Bounded by this artifact: its bar and dialog are not components of an outer Renderer.
      const target = readSourceTarget(event.target, rootRef.current);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      const picked = event.type === "click" ? boundTarget(event.target) : null;
      if (picked) openPopover(picked);
    },
    [inspecting, openPopover],
  );
  // While inspecting, each data-bound component is outlined, and keyboard users reach it: Tab
  // stops on each one, and Enter or Space picks the focused one. The marks follow the DOM (items
  // that render once data loads) and the sources, and are given back when inspect mode ends.
  useEffect(() => {
    if (!inspecting) return;
    const areas = [rootRef.current, renderInHtmlElement].filter(
      (area): area is HTMLElement => !!area,
    );
    const marks = createInspectMarks(rootRef.current);
    const update = () => marks.update(areas, sourcesStore.get());
    update();
    const unsubscribe = sourcesStore.subscribe(update);
    const observer = new MutationObserver(update);
    for (const area of areas) observer.observe(area, { childList: true, subtree: true });
    return () => {
      unsubscribe();
      observer.disconnect();
      marks.clear();
    };
  }, [inspecting, renderInHtmlElement, sourcesStore]);
  const onInspectKey = useCallback(
    (event: ReactKeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const element = event.target as Element;
      if (!element.hasAttribute?.(BOUND)) return;
      const target = boundTarget(element);
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      openPopover(target);
    },
    [openPopover],
  );
  // Escape undoes one step: in the menu, from a source back to its list, then the menu closes;
  // in the popover, from a source back to its list, then the popover closes; then inspect mode
  // ends. A menu, list or dialog of the dashboard's own closes before any of them.
  const popoverOpen = enableProvenance && popover !== null;
  const popoverSource = popover?.source ?? null;
  const menuOpen = enableProvenance && menu !== null;
  const menuSource = menu?.source ?? null;
  useEffect(() => {
    if (!inspecting && !popoverOpen && !menuOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as Element | null;
      const owner = target?.closest?.(OWNS_ESCAPE);
      if (owner && !owner.hasAttribute(POPOVER) && !owner.hasAttribute(MENU)) return;
      event.preventDefault();
      if (menuSource !== null) setMenuSource(null);
      else if (menuOpen) closeMenu();
      else if (popoverSource !== null) setPopoverSource(null);
      else if (popoverOpen) closePopover();
      else setInspecting(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [
    inspecting,
    popoverOpen,
    popoverSource,
    menuOpen,
    menuSource,
    setInspecting,
    setPopoverSource,
    closePopover,
    setMenuSource,
    closeMenu,
  ]);
  // While inspecting, the outlined component under the pointer turns solid: set on the element
  // directly, so moving the mouse re-renders nothing.
  const hovered = useRef<Element | null>(null);
  const setHovered = useCallback((target: SourceTarget | null) => {
    const element = target ? anchorOf(target) : null;
    if (hovered.current === element) return;
    hovered.current?.removeAttribute("data-openui-hover");
    element?.setAttribute("data-openui-hover", "");
    hovered.current = element;
  }, []);
  const onInspectHover = useCallback(
    (event: SyntheticEvent) => {
      const target = boundTarget(event.target);
      setHovered(target);
      // The last pick stays solid after its popover closes, until another one is hovered.
      const element = target ? anchorOf(target) : null;
      if (element && !menuOpen && !popoverOpen) {
        setSelection((current) => (current && element !== anchorOf(current) ? null : current));
      }
    },
    [setHovered, menuOpen, popoverOpen],
  );
  const clearHovered = useCallback(() => setHovered(null), [setHovered]);
  useEffect(() => {
    if (!inspecting) clearHovered();
    return clearHovered;
  }, [inspecting, clearHovered]);
  // Another artifact: start over. (Closing or a remount for live data unmounts the bridge,
  // which clears the selection too.)
  // An edit can give a component id (`lead.2`) to another component: start over too.
  useEffect(() => setSelection(null), [id, program]);
  useEffect(() => {
    setMenu(null);
    setPopover(null);
  }, [id]);
  // The pick's outline stays solid: on the element inspect mode outlined.
  useEffect(() => {
    if (!enableProvenance || !selection) return;
    const picked = anchorOf(selection);
    picked.setAttribute("data-openui-selected", "");
    const marked = [selection.element, picked];
    // A component can replace a selected element, e.g. when data loads: the selection is gone.
    const observer = new MutationObserver(() => {
      if (!marked.every((el) => el.isConnected)) setSelection(null);
    });
    // The content can be portaled into `renderInHtmlElement`, outside the root.
    for (const area of [rootRef.current, renderInHtmlElement]) {
      if (area) observer.observe(area, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
      picked.removeAttribute("data-openui-selected");
    };
  }, [enableProvenance, selection, renderInHtmlElement]);

  // ── Slots and layout ──
  const regions = useMemo(() => extractRegions(children), [children]);
  const chrome = (
    <RegionProvider region="chrome">
      {regions.chrome ?? <Chrome actions={actions} />}
    </RegionProvider>
  );

  return (
    <RendererStateContext.Provider value={state}>
      <ProvenanceContext.Provider value={provenance}>
        <ContentConfigContext.Provider value={contentConfig}>
          <div
            ref={rootRef}
            className={clsx(styles.root, names.root, className)}
            data-openui-inspecting={inspecting || undefined}
            onClickCapture={inspecting ? onInspectCapture : undefined}
            onPointerDownCapture={inspecting ? onInspectCapture : undefined}
            onMouseDownCapture={inspecting ? onInspectCapture : undefined}
            onKeyDownCapture={inspecting ? onInspectKey : undefined}
            onMouseOver={inspecting ? onInspectHover : undefined}
            onMouseLeave={inspecting ? clearHovered : undefined}
          >
            {preview ? (
              <>
                <RegionProvider region="preview">{regions.preview ?? <Preview />}</RegionProvider>
                {/* `null`: your element isn't mounted yet (a ref callback hasn't run). */}
                {isOpen &&
                  renderInHtmlElement !== null &&
                  (renderInHtmlElement ? createPortal(chrome, renderInHtmlElement) : chrome)}
              </>
            ) : (
              <RegionProvider region="chrome">{regions.chrome ?? <Content />}</RegionProvider>
            )}
          </div>
        </ContentConfigContext.Provider>
      </ProvenanceContext.Provider>
    </RendererStateContext.Provider>
  );
}

/** The slots every renderer carries, such as `LiveArtifactRenderer.Preview`. */
export const slots = {
  Preview,
  PreviewTitle,
  PreviewDescription,
  PreviewLoader,
  PreviewError,
  Chrome,
  ChromeTitle,
  ChromeLoader,
  ChromeActions,
  EditedNotice,
  RefreshButton,
  CloseButton,
  ProvenanceToggle,
  Content,
  Pending,
  Loading,
  Error: ErrorSlot,
  Provenance,
};
