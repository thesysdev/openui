"use client";

import { AGENTS } from "@/app/(home)/components/AgentPicker/AgentPicker";
import { copyText } from "@/lib/copy-text";
import {
  AGENT_SETUP_PROMPT,
  DASHBOARDS_SETUP_PROMPT,
  GATEWAY_SETUP_PROMPT,
  OBSERVABILITY_SDK_SETUP_PROMPT,
  OBSERVABILITY_SETUP_PROMPT,
  RELIABILITY_SETUP_PROMPT,
} from "@/lib/setup-prompts";
import { Check, Copy } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";

/* The site's "Setup for agents" prompts, by name, so a docs page shows the
   same text the marketing pages copy. */
const PROMPTS = {
  openui: AGENT_SETUP_PROMPT,
  gateway: GATEWAY_SETUP_PROMPT,
  dashboards: DASHBOARDS_SETUP_PROMPT,
  reliability: RELIABILITY_SETUP_PROMPT,
  review: OBSERVABILITY_SETUP_PROMPT,
  "observability-sdk": OBSERVABILITY_SDK_SETUP_PROMPT,
} as const;

export type AgentPromptName = keyof typeof PROMPTS;

const COPY_FEEDBACK_MS = 1800;

/* Prompts are prose with the odd `command` in backticks: show those as code. */
function renderPrompt(text: string) {
  return text.split(/(`[^`]+`)/g).map((part, i) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code
        key={i}
        className="rounded border border-fd-border bg-fd-muted px-1 py-0.5 font-mono text-[0.85em]"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/**
 * A prompt to paste into a coding agent: the full text, with the agents it is
 * written for and a copy button. Pass `name` for one of the shared setup
 * prompts, or `prompt` for a page's own.
 */
export function AgentPrompt({ name, prompt }: { name?: AgentPromptName; prompt?: string }) {
  const text = prompt ?? (name ? PROMPTS[name] : undefined);
  if (!text) throw new Error("AgentPrompt needs a `name` or a `prompt`.");

  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function onCopy() {
    if (!(await copyText(text!))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  }

  return (
    <div className="not-prose my-6 overflow-hidden rounded-xl border border-fd-border bg-fd-card shadow-sm">
      <div className="flex items-center gap-3 border-b border-fd-border px-4 py-2.5">
        <div className="flex -space-x-1.5" aria-hidden>
          {AGENTS.map((agent) => (
            <span
              key={agent.id}
              className="flex size-6 items-center justify-center rounded-full border border-fd-border bg-fd-background"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={agent.mark}
                alt=""
                className={`size-3.5 ${agent.inkMark ? "dark:invert" : ""}`}
              />
            </span>
          ))}
        </div>
        <span className="text-sm text-fd-muted-foreground">
          Paste into Claude Code, Cursor, or Codex
        </span>
        <button
          type="button"
          onClick={onCopy}
          className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-fd-primary px-3 py-1.5 text-xs font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
        >
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <p className="m-0 px-4 py-3.5 text-sm leading-relaxed text-fd-foreground">
        {renderPrompt(text)}
      </p>
    </div>
  );
}
