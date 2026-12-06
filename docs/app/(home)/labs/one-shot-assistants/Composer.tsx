import { ArrowUp, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import styles from "./Composer.module.css";

/* The hero reel's input bar as pieces: a sentence of plain text and chips,
   inside the white bar with its send button. No state here. A chip marked
   `active` is the one whose picker is open above the bar. */

export type Tone = "park" | "date" | "people" | "budget" | "stay" | "kid" | "water";
export type Segment = string | { chip: string; tone: Tone; icon: LucideIcon; active?: boolean };

export function Chip({ segment }: { segment: Exclude<Segment, string> }) {
  const Icon = segment.icon;
  return (
    <span className={styles.chip} data-c={segment.tone} data-active={segment.active || undefined}>
      <span className={styles.tile}>
        <Icon aria-hidden="true" />
      </span>
      {segment.chip}
    </span>
  );
}

/* A sentence, with an optional caret after it while it is being typed. */
export function Sentence({
  segments,
  caret = false,
}: {
  segments: readonly Segment[];
  caret?: boolean;
}) {
  return (
    <>
      {segments.map((segment, i) =>
        typeof segment === "string" ? segment : <Chip key={i} segment={segment} />,
      )}
      {caret && <span className={styles.caret} aria-hidden="true" />}
    </>
  );
}

/* `send` swaps the send button's arrow for something else, and `sendState`
   names the button's state for a demo to style (sending, done). */
export function Composer({
  children,
  className = "",
  style,
  send,
  sendState,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  send?: ReactNode;
  sendState?: string;
}) {
  return (
    <div className={`${styles.palette} ${styles.composer} ${className}`} style={style}>
      <span className={styles.sentence}>{children}</span>
      <span className={styles.send} data-state={sendState} aria-hidden="true">
        {send ?? <ArrowUp strokeWidth={2.4} />}
      </span>
    </div>
  );
}

export const palette = styles.palette;
