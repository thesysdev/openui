import { useThread, useThreadList } from "@openuidev/react-headless";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { EllipsisIcon, MessageCircle, PencilIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLayoutContext } from "../../context/LayoutContext";
import { Button } from "../Button";
import { IconButton } from "../IconButton";
import { Skeleton } from "../Skeleton";
import { useOptionalNav } from "./_shared/navContext";
import { useAgentInterfaceStore } from "./_shared/store";
import { RenameChatDialog } from "./RenameChatDialog";

const THREAD_SKELETON_WIDTHS = ["78%", "62%", "86%", "70%"];

export interface ThreadMenuContext {
  id: string;
  title: string;
  isSelected: boolean;
  /** True only when this thread is the selected thread and its response is still running. */
  isRunning: boolean;
}

interface ThreadMenuActionBase {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
}

export type ThreadMenuAction = ThreadMenuActionBase &
  (
    | {
        href: string;
        target?: string;
        rel?: string;
        onSelect?: never;
      }
    | {
        href?: never;
        target?: never;
        rel?: never;
        onSelect: () => void;
      }
  );

export type GetThreadMenuActions = (
  thread: ThreadMenuContext,
) => readonly ThreadMenuAction[] | undefined;

export interface ThreadListProps {
  className?: string;
  /** Additional actions rendered above Rename and Delete in every thread's overflow menu. */
  getThreadMenuActions?: GetThreadMenuActions;
}

const ThreadListSkeleton = () => (
  <div
    className="openui-agent-thread-list-skeleton"
    role="status"
    aria-live="polite"
    aria-label="Loading threads"
  >
    <div className="openui-agent-thread-list-skeleton__group" aria-hidden="true">
      <Skeleton height="12px" width="48px" />
    </div>
    {THREAD_SKELETON_WIDTHS.map((width, index) => (
      <div
        key={`${width}-${index}`}
        className="openui-agent-thread-list-skeleton__row"
        aria-hidden="true"
      >
        <Skeleton height="14px" width={width} />
      </div>
    ))}
  </div>
);

export const ThreadButton = ({
  id,
  title,
  className,
  getThreadMenuActions,
}: {
  id: string;
  title: string;
  className?: string;
  getThreadMenuActions?: GetThreadMenuActions;
}) => {
  const selectThread = useThreadList((s) => s.selectThread);
  const deleteThread = useThreadList((s) => s.deleteThread);
  const selectedThreadId = useThreadList((s) => s.selectedThreadId);
  const selectedThreadIsRunning = useThread((s) => s.isRunning);
  const { isSidebarOpen, setIsSidebarOpen } = useAgentInterfaceStore((state) => ({
    isSidebarOpen: state.isSidebarOpen,
    setIsSidebarOpen: state.setIsSidebarOpen,
  }));
  const { layout } = useLayoutContext();
  const nav = useOptionalNav();
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const isSelected = selectedThreadId === id;
  const customActions =
    getThreadMenuActions?.({
      id,
      title,
      isSelected,
      isRunning: isSelected && selectedThreadIsRunning,
    }) ?? [];
  const [isRenameOpen, setIsRenameOpen] = useState(false);

  return (
    <div
      className={clsx(
        "openui-agent-thread-button",
        {
          "openui-agent-thread-button--selected": isSelected,
          "openui-agent-thread-button--actions-open": isActionsOpen,
        },
        className,
      )}
    >
      <button
        className="openui-agent-thread-button-title"
        onClick={() => {
          if (layout === "mobile") {
            setIsSidebarOpen(!isSidebarOpen);
          }
          selectThread(id);
          // Auto-clear any active route so the thread view surfaces.
          if (nav && nav.path !== undefined) {
            nav.navigate(undefined);
          }
        }}
      >
        <MessageCircle className="openui-agent-thread-button-icon" size="1em" aria-hidden="true" />
        <span className="openui-agent-thread-button-label">{title}</span>
      </button>
      <DropdownMenu.Root open={isActionsOpen} onOpenChange={setIsActionsOpen}>
        <DropdownMenu.Trigger asChild>
          <IconButton
            className="openui-agent-thread-button-dropdown-trigger"
            icon={<EllipsisIcon size="1em" />}
            size="2-extra-small"
            variant="tertiary"
            aria-label="Thread actions"
          />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="openui-agent-thread-button-dropdown-menu"
            side="bottom"
            align="start"
            sideOffset={4}
            onCloseAutoFocus={(e) => {
              if (isRenameOpen) e.preventDefault();
            }}
          >
            {customActions.map((action) =>
              action.href ? (
                <DropdownMenu.Item key={action.id} asChild>
                  <a
                    className="openui-button-base openui-button-base-tertiary openui-button-base-extra-small openui-agent-thread-button-dropdown-menu-item"
                    href={action.href}
                    target={action.target}
                    rel={action.rel}
                  >
                    {action.icon}
                    {action.label}
                  </a>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item key={action.id} asChild onSelect={action.onSelect}>
                  <Button
                    className="openui-agent-thread-button-dropdown-menu-item"
                    iconLeft={action.icon}
                    size="extra-small"
                    variant="tertiary"
                  >
                    {action.label}
                  </Button>
                </DropdownMenu.Item>
              ),
            )}
            {customActions.length > 0 && (
              <DropdownMenu.Separator className="openui-agent-thread-button-dropdown-menu-separator" />
            )}
            <DropdownMenu.Item asChild onSelect={() => setIsRenameOpen(true)}>
              <Button
                className="openui-agent-thread-button-dropdown-menu-item"
                iconLeft={<PencilIcon size="1em" />}
                size="extra-small"
                variant="tertiary"
              >
                Rename
              </Button>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              asChild
              onSelect={() => {
                deleteThread(id);
              }}
            >
              <Button
                buttonType="destructive"
                className="openui-agent-thread-button-dropdown-menu-item"
                iconLeft={<Trash2Icon size="1em" />}
                size="extra-small"
                variant="tertiary"
              >
                Delete
              </Button>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <RenameChatDialog threadId={id} open={isRenameOpen} onOpenChange={setIsRenameOpen} />
    </div>
  );
};

export const ThreadList = ({ className, getThreadMenuActions }: ThreadListProps) => {
  const threads = useThreadList((s) => s.threads);
  const isLoadingThreads = useThreadList((s) => s.isLoadingThreads);
  const loadThreads = useThreadList((s) => s.loadThreads);
  const [hasRequestedThreads, setHasRequestedThreads] = useState(false);
  const [scrollMasks, setScrollMasks] = useState({ top: false, bottom: false });
  const listRef = useRef<HTMLDivElement>(null);

  const updateScrollMasks = useCallback(() => {
    const list = listRef.current;
    if (!list) return;

    const maxScrollTop = list.scrollHeight - list.clientHeight;
    const nextMasks = {
      top: maxScrollTop > 0 && list.scrollTop > 1,
      bottom: maxScrollTop > 0 && list.scrollTop < maxScrollTop - 1,
    };

    setScrollMasks((current) =>
      current.top === nextMasks.top && current.bottom === nextMasks.bottom ? current : nextMasks,
    );
  }, []);

  useEffect(() => {
    setHasRequestedThreads(true);
    loadThreads();
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    updateScrollMasks();

    const resizeObserver = new ResizeObserver(updateScrollMasks);
    resizeObserver.observe(list);
    const mutationObserver = new MutationObserver(updateScrollMasks);
    mutationObserver.observe(list, { childList: true, subtree: true });
    list.addEventListener("scroll", updateScrollMasks, { passive: true });

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      list.removeEventListener("scroll", updateScrollMasks);
    };
  }, [updateScrollMasks]);

  const showSkeleton = !hasRequestedThreads || isLoadingThreads;

  return (
    <div
      ref={listRef}
      className={clsx(
        "openui-agent-thread-list",
        {
          "openui-agent-thread-list--mask-top": scrollMasks.top,
          "openui-agent-thread-list--mask-bottom": scrollMasks.bottom,
        },
        className,
      )}
    >
      {showSkeleton ? (
        <ThreadListSkeleton />
      ) : (
        <div className="openui-agent-thread-list-content">
          {threads.length > 0 && <div className="openui-agent-thread-list-group">Threads</div>}
          {threads.map((thread) => (
            <ThreadButton
              key={thread.id}
              id={thread.id}
              title={thread.title}
              getThreadMenuActions={getThreadMenuActions}
            />
          ))}
        </div>
      )}
    </div>
  );
};
