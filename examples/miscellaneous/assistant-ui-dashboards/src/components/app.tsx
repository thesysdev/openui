"use client";

import { Thread } from "@/components/assistant-ui/elements/thread.aui";
import { cn } from "@/lib/utils";
import { useChatRuntime } from "@assistant-ui/ai-sdk";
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
import { useState, useSyncExternalStore } from "react";
import {
  DashboardCard,
  OpenDashboardProvider,
  SavedDashboard,
  useOpenDashboard,
} from "./dashboard";
import { DashboardRail } from "./dashboard-rail";
import { Notch } from "./notch";
import { ShaderBackdrop } from "./shader-backdrop";
import { localThreadList } from "./threads";

const token = "/api/frontend-token";

// The dashboard tools run in /api/chat (`dashboards.tools()`); the chat shows a card for each call,
// in the message rather than in the tool-call group. Other tool calls, such as get_dashboard,
// show in the chat's tool-call group.
const dashboardCard = { type: "backend", display: "standalone", render: DashboardCard } as const;

export default function App({ apiBaseUrl }: { apiBaseUrl?: string }) {
  // Each thread posts to /api/chat, which runs the dashboard tools on the server. Threads are
  // kept in this browser (src/components/threads.tsx), not in OpenUI Cloud.
  const runtime = useRemoteThreadListRuntime({
    runtimeHook: () => useChatRuntime(),
    adapter: localThreadList,
  });
  return (
    // The dashboards' renderers and the rail read OpenUI Cloud through this provider: it fetches
    // the frontend token from /api/frontend-token and refreshes it before it expires.
    <OpenUICloudProvider token={token} apiBaseUrl={apiBaseUrl}>
      <AssistantRuntimeProvider runtime={runtime}>
        <Scopes />
      </AssistantRuntimeProvider>
    </OpenUICloudProvider>
  );
}

function Scopes() {
  const aui = useAui();
  const config = AuiConfig({
    tools: Tools({ toolkit: { create_dashboard: dashboardCard, edit_dashboard: dashboardCard } }),
    suggestions: Suggestions([
      "Did the lira, peso and real fall faster than prices rose at home?",
      "Today's oil price against 160 years of oil prices, adjusted for inflation",
      "Has gold kept up with inflation in the US, UK and Japan this year?",
      "G7 currencies against the dollar this year, next to each country's inflation",
    ]),
  });
  return (
    <AuiProvider extends={aui} config={config}>
      <OpenDashboardProvider>
        <Layout />
      </OpenDashboardProvider>
    </AuiProvider>
  );
}

/** The rail on the left, the open dashboard in the middle, the chat on the right. */
const noSubscribe = () => () => {};
const isBrowser = () => true;
const isServer = () => false;

function Layout() {
  const { open, setPanel } = useOpenDashboard();
  const emptyThread = useAuiState((state) => state.thread.isEmpty);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  // A fresh chat with nothing open is the start page: the chat takes the whole width. Chats live
  // in localStorage, so the server can't tell; it renders the start page, which a reload opens
  // on anyway, and the layout follows the chat once the browser takes over.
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
              <Thread components={{ Welcome }} />
            </div>
          </div>
        </aside>
      )}
      {chatCollapsed && !start && (
        <button
          type="button"
          onClick={() => setChatCollapsed(false)}
          className="absolute top-2 right-3 z-20 flex h-7 items-center gap-1.5 rounded-md border bg-background px-2.5 text-sm text-muted-foreground transition-colors duration-150 animate-in fade-in hover:bg-foreground/[0.03] hover:text-foreground"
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
        label="Thinking…"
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
        Ask about countries or markets, and a dashboard opens beside the chat, with data from Our
        World in Data and live prices.
      </p>
    </div>
  );
}
