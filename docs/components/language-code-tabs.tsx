"use client";

import { cn } from "@/lib/cn";
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from "fumadocs-ui/components/codeblock";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "fumadocs-ui/components/ui/popover";
import { Check, ChevronDown } from "lucide-react";
import {
  Children,
  isValidElement,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";

type PaneProps = { value: string; language: string; children?: ReactNode };

/** One tab's code in one language. */
export function LanguageCodeTab({ children }: PaneProps) {
  return children;
}

// The language is one choice for the whole site, so every block on every page follows it.
const STORAGE_KEY = "openui-docs-language";
const DEFAULT_LANGUAGE = "TypeScript";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function setLanguage(language: string) {
  localStorage.setItem(STORAGE_KEY, language);
  for (const listener of listeners) listener();
}

/**
 * Code tabs with a language picker. `remarkLanguageCodeTabs` builds it from `tab="…"` fences in
 * both TypeScript and Python. A tab one language doesn't have falls back to its first tab, and the
 * picked tab comes back when you switch language again.
 */
export function LanguageCodeTabs({ groupId, children }: { groupId?: string; children: ReactNode }) {
  const panes = Children.toArray(children).filter((child): child is ReactElement<PaneProps> =>
    isValidElement<PaneProps>(child),
  );
  const languages = [...new Set(panes.map((pane) => pane.props.language))];
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY),
    () => null,
  );
  // TypeScript until the reader picks another language, whichever language's fence comes first.
  const fallback = languages.includes(DEFAULT_LANGUAGE) ? DEFAULT_LANGUAGE : languages[0];
  const language = stored && languages.includes(stored) ? stored : fallback;
  const shown = panes.filter((pane) => pane.props.language === language);
  const tabs = [...new Set(shown.map((pane) => pane.props.value))];
  const [selected, setSelected] = useState(tabs[0]);

  return (
    <CodeBlockTabs
      groupId={groupId}
      persist={groupId !== undefined}
      value={tabs.includes(selected) ? selected : tabs[0]}
      onValueChange={setSelected}
    >
      <div className="flex items-center">
        <CodeBlockTabsList className="min-w-0 flex-1">
          {tabs.map((tab) => (
            <CodeBlockTabsTrigger key={tab} value={tab}>
              {tab}
            </CodeBlockTabsTrigger>
          ))}
        </CodeBlockTabsList>
        {/* The same dropdown as the page's "Open" menu (components/ai/page-actions.tsx). */}
        <Popover>
          <PopoverTrigger
            aria-label={`Language: ${language}`}
            className={cn(
              // Shorter than size "sm" so it sits inside the tab row instead of filling it.
              buttonVariants({
                color: "secondary",
                size: "sm",
                className: "me-2 h-6 shrink-0 gap-1.5 py-0",
              }),
            )}
          >
            {language}
            <ChevronDown className="text-fd-muted-foreground size-3.5" />
          </PopoverTrigger>
          <PopoverContent align="end" className="flex min-w-40 flex-col">
            {languages.map((option) => (
              <PopoverClose
                key={option}
                aria-pressed={option === language}
                onClick={() => setLanguage(option)}
                className="hover:text-fd-accent-foreground hover:bg-fd-accent inline-flex items-center gap-2 rounded-lg p-2 text-sm"
              >
                {option}
                {option === language && (
                  <Check className="text-fd-muted-foreground ms-auto size-3.5" />
                )}
              </PopoverClose>
            ))}
          </PopoverContent>
        </Popover>
      </div>
      {tabs.map((tab) => (
        <CodeBlockTab key={tab} value={tab}>
          {shown.filter((pane) => pane.props.value === tab)}
        </CodeBlockTab>
      ))}
    </CodeBlockTabs>
  );
}
