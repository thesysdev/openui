"use client";

import { Thread } from "@/components/assistant-ui/elements/thread.aui";
import { cn } from "@/lib/utils";
import { AssistantChatTransport, useChatRuntime } from "@assistant-ui/ai-sdk";
import {
  AssistantRuntimeProvider,
  AuiConfig,
  AuiProvider,
  Suggestions,
  Tools,
  useAui,
  useAuiState,
  useRemoteThreadListRuntime,
} from "@assistant-ui/react";
import { OpenUICloudProvider } from "@openuidev/react-ui/cloud";
import { LayoutDashboard, LoaderCircle, MessageSquare, PanelRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  DashboardCard,
  OpenDashboardProvider,
  SavedDashboard,
  SelectedDashboard,
  useKeepChatOfOpen,
  useOpenDashboard,
} from "./dashboard";
import { DashboardRail } from "./dashboard-rail";
import { Notch } from "./notch";
import { ShaderBackdrop } from "./shader-backdrop";
import { localThreadList } from "./threads";

const token = "/api/frontend-token";

// Dashboard tool calls get a card in the message; other tool calls show in the tool group.
const dashboardCard = { type: "backend", display: "standalone", render: DashboardCard } as const;

export default function App({ apiBaseUrl }: { apiBaseUrl?: string }) {
  return (
    // Renderers and the rail reach OpenUI Cloud with the token from /api/frontend-token.
    <OpenUICloudProvider token={token} apiBaseUrl={apiBaseUrl}>
      <OpenDashboardProvider>
        <Chat />
      </OpenDashboardProvider>
    </OpenUICloudProvider>
  );
}

/** Each thread posts to /api/chat with the open dashboard; threads are kept in this browser. */
function Chat() {
  const { open } = useOpenDashboard();
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  const transport = useMemo(
    () =>
      new AssistantChatTransport({
        body: () => {
          const { id, name } = openRef.current ?? {};
          return id ? { dashboard: { id, name } } : {};
        },
      }),
    [],
  );
  const runtime = useRemoteThreadListRuntime({
    runtimeHook: () => useChatRuntime({ transport }),
    adapter: localThreadList,
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Scopes />
    </AssistantRuntimeProvider>
  );
}

function Scopes() {
  const aui = useAui();
  useKeepChatOfOpen();
  const config = AuiConfig({
    tools: Tools({ toolkit: { create_dashboard: dashboardCard, edit_dashboard: dashboardCard } }),
    suggestions: Suggestions([
      "Bitcoin, Ethereum and gold: live prices, and how they've moved this year",
      "Nvidia, Apple, Microsoft and Tesla: live prices, and which is up most this year",
      "The S&P 500, gold or Bitcoin: which did best this year, and which fell furthest from its peak?",
      "How have the yen, lira and real held up against the dollar this year?",
    ]),
  });
  return (
    <AuiProvider extends={aui} config={config}>
      <Layout />
    </AuiProvider>
  );
}

const noSubscribe = () => () => {};
const isBrowser = () => true;
const isServer = () => false;

/** The rail on the left, the open dashboard in the middle, the chat on the right. */
function Layout() {
  const { open, setPanel } = useOpenDashboard();
  const emptyThread = useAuiState((state) => state.thread.isEmpty);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  // A fresh chat with nothing open is the start page. The server can't read localStorage, so it
  // renders the start page, which a reload opens on anyway.
  const inBrowser = useSyncExternalStore(noSubscribe, isBrowser, isServer);
  const start = !inBrowser || (emptyThread && !open);

  return (
    <div className="relative flex h-dvh overflow-hidden bg-background">
      <DashboardRail />
      <main className="relative min-w-0 flex-1">
        {start ? (
          <div className="h-full animate-in fade-in duration-200">
            <Thread components={{ Welcome }} />
          </div>
        ) : (
          <>
            {!open && <Waiting />}
            {/* Dashboards open here, in the renderer's own panel. */}
            <div ref={setPanel} className="h-full" />
            {open?.key.startsWith("rail:") && open.id && (
              <SavedDashboard key={open.key} id={open.id} />
            )}
          </>
        )}
      </main>
      {!start && (
        // Collapsing animates the width; the inner column keeps 400px so nothing reflows.
        <aside
          className={cn(
            "relative max-w-[calc(100vw-3.5rem)] shrink-0 overflow-hidden border-l transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
            chatCollapsed ? "w-0 border-l-0" : "w-100",
          )}
        >
          <div className="flex h-full w-100 max-w-[calc(100vw-3.5rem)] flex-col">
            <button
              type="button"
              onClick={() => setChatCollapsed(true)}
              aria-label="Collapse chat"
              title="Collapse chat"
              className="absolute top-2 left-3 z-10 flex size-7 items-center justify-center rounded-md border text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.03] hover:text-foreground"
            >
              <PanelRight className="size-4" />
            </button>
            <div className="min-h-0 flex-1 pt-10">
              <Thread docked components={{ ComposerExtra: SelectedDashboard }} />
            </div>
          </div>
        </aside>
      )}
      {chatCollapsed && !start && (
        <button
          type="button"
          onClick={() => setChatCollapsed(false)}
          className="absolute right-18 bottom-3.5 z-20 flex h-9 items-center gap-1.5 rounded-lg border bg-background px-3 text-sm text-foreground shadow-md transition-colors duration-150 animate-in fade-in hover:bg-muted"
        >
          <MessageSquare className="size-3.5" />
          Edit with chat
        </button>
      )}
    </div>
  );
}

/** Nothing open yet: a slow backdrop, and a notch while the agent works. */
function Waiting() {
  const running = useAuiState((state) => state.thread.isRunning);
  return (
    <div className="absolute inset-0">
      <Notch
        show={running}
        icon={<LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" />}
        label="Working on it…"
      />
      <ShaderBackdrop />
    </div>
  );
}

/** The chat's empty state, above assistant-ui's suggestions. */
function Welcome() {
  return (
    <div className="mb-6 flex flex-col gap-2 px-2">
      <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <LayoutDashboard className="size-5" />
      </span>
      <h1 className="text-2xl font-medium tracking-tight">OpenUI Dashboards</h1>
      <p className="text-sm text-muted-foreground">
        Ask about currencies, crypto, commodities or stocks, and a dashboard opens beside the chat,
        with live prices.
      </p>
    </div>
  );
}
