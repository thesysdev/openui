"use client";

import { ToolFallback } from "@/components/assistant-ui/elements/tool-fallback.aui";
import { useAuiState, type ToolCallMessagePartProps } from "@assistant-ui/react";
import { LiveArtifactRenderer } from "@openuidev/react-ui/cloud";
import { LayoutDashboard } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { library } from "../library";
import { rememberChat, rememberChatOf } from "./threads";

// Dashboards open in the main area, in the renderer's own panel (`renderInHtmlElement`).

const interpreter = { url: "/api/interpreter" };

/** The open dashboard: the card or rail item that opened it, and its id once known. */
type Open = { key: string; id?: string; name?: string };

const OpenDashboard = createContext<{
  open: Open | null;
  setOpen: (open: Open | null) => void;
  /** The element dashboards open in. */
  panel: HTMLElement | null;
  setPanel: (panel: HTMLElement | null) => void;
}>({ open: null, setOpen: () => {}, panel: null, setPanel: () => {} });

export function OpenDashboardProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  return (
    <OpenDashboard.Provider value={{ open, setOpen, panel, setPanel }}>
      {children}
    </OpenDashboard.Provider>
  );
}

export const useOpenDashboard = () => useContext(OpenDashboard);

/** A new chat started on a dashboard from the rail becomes that dashboard's chat. */
export function useKeepChatOfOpen() {
  const { open } = useOpenDashboard();
  const chatId = useAuiState((state) => state.threadListItem.remoteId);
  const chatBefore = useRef(chatId);
  useEffect(() => {
    if (chatBefore.current === undefined && chatId && open?.id) rememberChatOf(open.id, chatId);
    chatBefore.current = chatId;
  }, [chatId, open]);
}

/** The open dashboard, shown as selected in the composer. */
export function SelectedDashboard() {
  const { open } = useOpenDashboard();
  if (!open?.id) return null;
  const name = open.name || "This dashboard";
  return (
    <span
      title={`Your message is about “${name}”`}
      className="flex h-7 max-w-60 min-w-0 animate-in items-center gap-1.5 rounded-md border bg-foreground/[0.03] px-2 text-xs text-muted-foreground duration-150 fade-in"
    >
      <LayoutDashboard className="size-3.5 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** The dashboard's id and name, from a create_dashboard or edit_dashboard result. */
function referenceIn(response?: string) {
  const params = new URLSearchParams(response?.match(/openui:content\?(\S+)/)?.[1]);
  return { id: params.get("artifact_id") ?? undefined, name: params.get("name") ?? undefined };
}

type DashboardToolProps = ToolCallMessagePartProps<{ title?: string; id?: string }, unknown>;

/** The renderer's preview card for a dashboard call. A live call opens its dashboard by itself. */
export function DashboardCard(props: DashboardToolProps) {
  const { toolName, toolCallId, args, result, isError, status } = props;
  const { open, setOpen, panel } = useOpenDashboard();
  const response = typeof result === "string" ? result : undefined;
  const reference = referenceIn(response);
  const id = reference.id;
  const name = reference.name ?? args?.title;
  const edit = toolName === "edit_dashboard";
  const isOpen = open?.key === toolCallId;
  const running = status?.type === "running";

  // So the rail can open this chat for the dashboard it made.
  const chatId = useAuiState((state) => state.threadListItem.remoteId);
  useEffect(() => {
    if (!edit && response && chatId) rememberChat(response, chatId);
  }, [edit, response, chatId]);

  const live = useRef(!response);
  const opened = useRef(false);
  useEffect(() => {
    if (!live.current || opened.current || isError) return;
    if (edit ? !response : !running && !response) return;
    opened.current = true;
    setOpen({ key: toolCallId, id, name });
  }, [edit, response, running, isError, id, name, toolCallId, setOpen]);

  // The panel learns the dashboard's id when the result arrives; a call that ends without one
  // closes it.
  useEffect(() => {
    if (!isOpen) return;
    if (id && open?.id !== id) setOpen({ key: toolCallId, id, name });
    else if (!id && !running) setOpen(null);
  }, [isOpen, id, name, open?.id, running, toolCallId, setOpen]);

  // A call that failed or stopped has no dashboard: the chat's own tool card shows why.
  if (isError || (!response && !running)) return <ToolFallback {...props} />;

  return (
    <div className="my-3 w-full max-w-md">
      <LiveArtifactRenderer
        response={response}
        library={library}
        interpreter={interpreter}
        renderInHtmlElement={panel}
        isOpen={isOpen}
        onOpenChange={(next) => setOpen(next ? { key: toolCallId, id, name } : null)}
      />
    </div>
  );
}

/** A dashboard picked from the rail. Only its panel shows: its card belongs to its chat. */
export function SavedDashboard({ id }: { id: string }) {
  const { setOpen, panel } = useOpenDashboard();
  return (
    <div hidden>
      <LiveArtifactRenderer
        id={id}
        library={library}
        interpreter={interpreter}
        renderInHtmlElement={panel}
        isOpen
        onOpenChange={(next) => !next && setOpen(null)}
      />
    </div>
  );
}
