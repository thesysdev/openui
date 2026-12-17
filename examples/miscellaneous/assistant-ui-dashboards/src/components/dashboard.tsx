"use client";

import { ToolFallback } from "@/components/assistant-ui/elements/tool-fallback.aui";
import { useAuiState, type ToolCallMessagePartProps } from "@assistant-ui/react";
import { LiveArtifactRenderer } from "@openuidev/react-ui/cloud";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { library } from "../library";
import { rememberChat, rememberChatOf } from "./threads";

// Dashboards open in the main area, in the renderer's own panel: each one's renderer is passed
// the main area's element as `renderInHtmlElement`, and its card stays in the chat.

const interpreter = { url: "/api/interpreter" };

/** The open dashboard: the card or rail item that opened it, and its id once known. */
type Open = { key: string; id?: string };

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

  // A chat that starts while a dashboard picked from the rail is open becomes that dashboard's
  // chat, so picking the dashboard again opens it. A chat gets its id when it sends its first message.
  const chatId = useAuiState((state) => state.threadListItem.remoteId);
  const chatBefore = useRef(chatId);
  useEffect(() => {
    if (chatBefore.current === undefined && chatId && open?.id) rememberChatOf(open.id, chatId);
    chatBefore.current = chatId;
  }, [chatId, open]);

  return (
    <OpenDashboard.Provider value={{ open, setOpen, panel, setPanel }}>
      {children}
    </OpenDashboard.Provider>
  );
}

export const useOpenDashboard = () => useContext(OpenDashboard);

/** The dashboard's id, from a create_dashboard or edit_dashboard result. */
const idOf = (response?: string) => response?.match(/artifact_id=(art_[A-Za-z0-9_-]+)/)?.[1];

type DashboardToolProps = ToolCallMessagePartProps<{ title?: string; id?: string }, unknown>;

/**
 * The chat's card for a create_dashboard or edit_dashboard call: the renderer's preview card,
 * which opens the dashboard in the main area. A call you watch opens it by itself, a new
 * dashboard as soon as the call starts (the panel shows the build until it streams), an edit
 * with its result. A card from a chat's history waits for a click.
 */
export function DashboardCard(props: DashboardToolProps) {
  const { toolName, toolCallId, result, isError, status } = props;
  const { open, setOpen, panel } = useOpenDashboard();
  const response = typeof result === "string" ? result : undefined;
  const id = idOf(response);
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
    setOpen({ key: toolCallId, id });
  }, [edit, response, running, isError, id, toolCallId, setOpen]);

  // The panel learns the dashboard's id when the result arrives; a call that ends without one
  // closes it.
  useEffect(() => {
    if (!isOpen) return;
    if (id && open?.id !== id) setOpen({ key: toolCallId, id });
    else if (!id && !running) setOpen(null);
  }, [isOpen, id, open?.id, running, toolCallId, setOpen]);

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
        onOpenChange={(next) => setOpen(next ? { key: toolCallId, id } : null)}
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
