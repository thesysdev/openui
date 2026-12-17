"use client";

import { cn } from "@/lib/utils";
import { ThreadListPrimitive } from "@assistant-ui/react";
import { useArtifactList } from "@openuidev/react-ui/cloud";
import {
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  MessageSquare,
  Plus,
  Search,
  TrendingUp,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { forwardRef, useRef, useState, type ButtonHTMLAttributes, type CSSProperties } from "react";
import { useOpenDashboard } from "./dashboard";
import { useOpenChatOf } from "./threads";

// The left rail: new dashboard on top, then the user's dashboards. Collapsed it is a column of
// 36px squares in a 56px rail; hovering opens it over the page. Icons sit 16px from the edge
// both ways, so they don't move when it opens.

const KINDS: { match: RegExp; icon: LucideIcon }[] = [
  { match: /top|best|leaderboard/i, icon: Trophy },
  { match: /user|author|people|poster/i, icon: Users },
  { match: /comment|discussion|thread/i, icon: MessageSquare },
  { match: /search|keyword|topic|mention/i, icon: Search },
  { match: /trend|growth|over time|activity/i, icon: TrendingUp },
];

const iconFor = (name: string) => KINDS.find(({ match }) => match.test(name))?.icon ?? LayoutGrid;

// One gradient runs down the list, sky blue to purple; each row samples its position.
function railTint(index: number, count: number): string {
  const percent = count > 1 ? Math.round((index / (count - 1)) * 100) : 0;
  return `color-mix(in oklab, #38bdf8, #8b5cf6 ${percent}%)`;
}

const EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

type RailItemProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  label: string;
  expanded: boolean;
  /** Actions carry a hairline border; dashboards only when open. */
  bordered?: boolean;
  active?: boolean;
  slotStyle?: CSSProperties;
  slotClassName?: string;
};

/** Every rail item is this one shape, so sizes, radii and icon positions match. */
const RailItem = forwardRef<HTMLButtonElement, RailItemProps>(function RailItem(
  {
    icon: ItemIcon,
    label,
    expanded,
    bordered,
    active,
    slotStyle,
    slotClassName,
    className,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      title={label}
      aria-current={active || undefined}
      className={cn(
        "flex h-9 shrink-0 items-center overflow-hidden rounded-lg border text-left text-sm transition-colors duration-150 hover:bg-foreground/[0.03]",
        expanded ? "w-full gap-2.5 px-[7px]" : "mx-auto w-9 justify-center gap-0 px-0",
        bordered || active ? "border-border" : "border-transparent",
        className,
      )}
      {...props}
    >
      <span
        className={cn("flex size-6 shrink-0 items-center justify-center rounded-md", slotClassName)}
        style={slotStyle}
      >
        <ItemIcon className="size-3.5" />
      </span>
      <span
        className={cn(
          "truncate whitespace-nowrap transition-opacity duration-200",
          expanded ? "min-w-0 flex-1 opacity-100" : "w-0 flex-none opacity-0",
        )}
      >
        {label}
      </span>
    </button>
  );
});

/**
 * A list's dashboards as of its last finished load. While a list reloads it shows every cached
 * dashboard, so the rail would shuffle and settle back.
 */
function useSettled<T>({ artifacts, isLoading }: { artifacts: T[]; isLoading: boolean }): T[] {
  const settled = useRef<T[]>([]);
  if (!isLoading) settled.current = artifacts;
  return settled.current;
}

export function DashboardRail() {
  const [hovered, setHovered] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const hoverTimer = useRef<number | null>(null);

  // The lists refresh by themselves when a dashboard finishes generating.
  const pinned = useArtifactList({ filter: { kind: "dashboard", pinned: true } });
  const recent = useArtifactList({ filter: { kind: "dashboard", pinned: false, limit: 20 } });
  const { open, setOpen } = useOpenDashboard();
  const openChatOf = useOpenChatOf();

  const allRows = [...useSettled(pinned), ...useSettled(recent)];
  const rows = showAll ? allRows : allRows.slice(0, 5);
  const olderCount = allRows.length - 5;

  return (
    <div
      className="relative h-full w-14 shrink-0"
      onMouseEnter={() => {
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        hoverTimer.current = window.setTimeout(() => setHovered(true), 150);
      }}
      onMouseLeave={() => {
        if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
        setHovered(false);
      }}
    >
      <nav
        className={cn(
          "absolute inset-y-0 left-0 z-40 flex flex-col gap-2 overflow-x-hidden overflow-y-auto border-r bg-background p-2 transition-[width,box-shadow] duration-300",
          EASE,
          hovered ? "w-60 shadow-lg" : "w-14",
        )}
      >
        <ThreadListPrimitive.New asChild>
          <RailItem
            icon={Plus}
            label="New dashboard"
            expanded={hovered}
            bordered
            slotClassName="text-muted-foreground"
            onClick={() => setOpen(null)}
          />
        </ThreadListPrimitive.New>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {rows.map((artifact, index) => {
            const color = railTint(index, rows.length);
            const active = open?.id === artifact.id;
            return (
              <RailItem
                key={artifact.id}
                icon={iconFor(artifact.name)}
                label={artifact.name || "Untitled dashboard"}
                expanded={hovered}
                active={active}
                slotStyle={{
                  background: `color-mix(in srgb, ${color} 14%, var(--background))`,
                  color,
                }}
                onClick={() => {
                  if (active) return;
                  setOpen({ key: `rail:${artifact.id}`, id: artifact.id });
                  openChatOf(artifact.id);
                }}
              />
            );
          })}
          {olderCount > 0 && (
            <RailItem
              icon={showAll ? ChevronUp : ChevronDown}
              label={showAll ? "Hide older" : `Show older (${olderCount})`}
              expanded={hovered}
              className="text-muted-foreground hover:text-foreground"
              slotClassName="text-muted-foreground"
              onClick={() => setShowAll((value) => !value)}
            />
          )}
          {rows.length === 0 && hovered && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground animate-in fade-in duration-200">
              {recent.isLoading ? "Loading…" : "Dashboards you create show up here."}
            </p>
          )}
        </div>
      </nav>
    </div>
  );
}
