"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type Ref } from "react";
import { Button } from "../Button";
import { names as fieldNames, fieldStyles } from "../Field/field.styles";
import { names, timerStyles } from "./timer.styles";

export interface TimerProps {
  /** Seconds left. The timer counts it down through onSecondsChange. */
  seconds: number;
  onSecondsChange: (seconds: number) => void;
  label?: string;
  /** Disables start and reset, e.g. while the answer is still streaming. */
  disabled?: boolean;
  /** Where a timer shown again left off: running, and what Reset goes back to. */
  resume?: { running: boolean; startedAt: number | null };
  onRunChange?: (running: boolean, startedAt: number | null) => void;
  rootRef?: Ref<HTMLDivElement>;
}

const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
};

/** A countdown with start, pause and reset. */
export function Timer({
  seconds,
  onSecondsChange,
  label,
  disabled,
  resume,
  onRunChange,
  rootRef,
}: TimerProps) {
  const left = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const [running, setRunning] = useState(resume?.running ?? false);
  // The ticking interval reads the latest value and setter, not the ones from when it started
  const live = useRef({ left, running, setValue: onSecondsChange });
  live.current = { left, running, setValue: onSecondsChange };
  // What Reset goes back to: the value when the countdown first started
  const [startedAt, setStartedAt] = useState<number | null>(resume?.startedAt ?? null);
  // A value this timer did not write (a mode switch) is a new duration, so Reset returns to it
  const own = useRef(left);
  useEffect(() => {
    if (left === own.current) return;
    own.current = left;
    setStartedAt((at) => (at === null ? at : live.current.running ? left : null));
  }, [left]);
  const report = useRef(onRunChange);
  report.current = onRunChange;
  useEffect(() => {
    report.current?.(running, startedAt);
  }, [running, startedAt]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const next = Math.max(0, live.current.left - 1);
      live.current.left = next;
      own.current = next;
      live.current.setValue(next);
      if (next === 0) setRunning(false);
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const toggle = () => {
    if (!running && startedAt === null) setStartedAt(left);
    setRunning(!running);
  };
  const reset = () => {
    setRunning(false);
    if (startedAt !== null) {
      own.current = startedAt;
      onSecondsChange(startedAt);
    }
    setStartedAt(null);
  };
  const done = left === 0 && startedAt !== null;

  return (
    <div
      ref={rootRef}
      className={clsx(timerStyles.root, names.root)}
      data-state={done ? "done" : running ? "running" : undefined}
      role="timer"
      aria-label={label || "Timer"}
    >
      <div className={clsx(timerStyles.read, names.read)}>
        {label && <span className={clsx(fieldStyles.label, fieldNames.label)}>{label}</span>}
        <span className={clsx(timerStyles.time, names.time)}>{clock(left)}</span>
      </div>
      <div className={clsx(timerStyles.actions, names.actions)}>
        <Button
          variant="solid"
          size="sm"
          icon={running ? "pause" : "play"}
          disabled={disabled || left === 0}
          onClick={toggle}
        >
          {running ? "Pause" : startedAt === null || left === 0 ? "Start" : "Resume"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon="rotate-ccw"
          disabled={disabled || startedAt === null}
          onClick={reset}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
