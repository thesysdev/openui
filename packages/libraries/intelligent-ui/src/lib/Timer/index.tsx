"use client";

import {
  type ComponentRenderer,
  defineComponent,
  isReactiveAssign,
  useFormName,
  useGetFieldValue,
  useIsStreaming,
} from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { Timer as TimerView } from "../../components/Timer";
import { useField, useFieldName } from "../controls";
import { usePreviousKeys } from "../stepKeys";
import { type TimerProps, TimerSchema } from "./schema";

export * from "./schema";

type Saved = {
  running: boolean;
  startedAt: number | null;
  left: number;
  at: number;
  stop?: () => void;
};
/** Timers that were hidden, per renderer, so one shown again goes on where it left off. */
const hidden = new WeakMap<object, Map<string, Saved>>();
const savedOf = (renderer: object) => {
  let saved = hidden.get(renderer);
  if (!saved) hidden.set(renderer, (saved = new Map()));
  return saved;
};

/** The answer an element is in: its outermost library element. */
function answerOf(element: Element | null) {
  let top = element;
  for (
    let up = element;
    up;
    up = up.parentElement?.closest('[class*="openui-intelligent-"]') ?? null
  )
    top = up;
  return top;
}

export const Timer = defineComponent({
  name: "Timer",
  props: TimerSchema,
  description:
    "Countdown with start, pause and reset. It counts the bound seconds down to 0, so other statements can react, e.g. $left == 0.",
  // Switching branches at the same position must unmount the previous countdown.
  component: (args) => <TimerBinding key={args.componentId} {...args} />,
});

const TimerBinding: ComponentRenderer<TimerProps> = ({ props, statementId, componentId }) => {
  const previousKeys = usePreviousKeys(statementId ? undefined : componentId, "Timer");
  const name = useFieldName(props.label, statementId, "Timer", previousKeys);
  const field = useField(name, props.seconds);
  const streaming = useIsStreaming();
  const seconds = typeof field.value === "number" ? field.value : Number(field.value);
  const getValue = useGetFieldValue();
  const form = useFormName();
  const saved = savedOf(getValue);
  const key = `${form ?? ""}\u0000${name}`;
  const readVar = ({ target, path = [] }: { target: string; path?: (string | number)[] }) =>
    path.reduce<any>((value, step) => value?.[step], getValue(undefined, target));
  // A timer hidden while running counted on: take off what is left of its time away. If its
  // value was changed meanwhile, that value wins and the timer starts afresh.
  const [resume] = useState(() => {
    const s = saved.get(key);
    if (!s || s.left !== seconds) return undefined;
    const left = s.running ? Math.max(0, s.left - Math.floor((Date.now() - s.at) / 1000)) : s.left;
    return { running: s.running && left > 0, startedAt: s.startedAt, left };
  });
  useEffect(() => {
    if (resume && resume.left !== seconds) field.setValue(resume.left);
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const run = useRef({ running: false, startedAt: null as number | null, left: seconds });
  run.current.left = seconds;
  const root = useRef<HTMLDivElement>(null);
  const value = useRef({ read: () => seconds, write: field.setValue });
  value.current = {
    read: () =>
      Number(isReactiveAssign(props.seconds) ? readVar(props.seconds) : getValue(form, name)),
    write: field.setValue,
  };
  useEffect(() => {
    saved.get(key)?.stop?.();
    const answer = answerOf(root.current);
    const state = run.current;
    return () => {
      const away: Saved = { ...state, at: Date.now() };
      saved.set(key, away);
      if (!away.running) return;
      // Hidden, it counts on for the statements that read it, while its answer is on the page.
      const { read, write } = value.current;
      const id = setInterval(() => {
        if (!answer?.isConnected || read() !== away.left) return clearInterval(id);
        const gone = Math.floor((Date.now() - away.at) / 1000);
        if (gone < 1) return;
        away.left = Math.max(0, away.left - gone);
        away.at += gone * 1000;
        if (away.left === 0) {
          away.running = false;
          clearInterval(id);
        }
        write(away.left);
      }, 1000);
      away.stop = () => clearInterval(id);
    };
  }, [saved, key]);
  return (
    <TimerView
      seconds={seconds}
      onSecondsChange={field.setValue}
      label={props.label}
      disabled={streaming}
      resume={resume}
      rootRef={root}
      onRunChange={(running, startedAt) => {
        run.current.running = running;
        run.current.startedAt = startedAt;
      }}
    />
  );
};
