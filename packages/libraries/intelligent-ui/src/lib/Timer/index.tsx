"use client";

import {
  defineComponent,
  useFormName,
  useGetFieldValue,
  useIsStreaming,
  useStateField,
} from "@openuidev/react-lang";
import { useEffect, useRef, useState } from "react";
import { Timer as TimerView } from "../../components/Timer";
import { useFieldName } from "../controls";
import { TimerSchema } from "./schema";

export * from "./schema";

type Saved = { running: boolean; startedAt: number | null; left: number; at: number };
/** Timers that were hidden, per renderer, so one shown again goes on where it left off. */
const hidden = new WeakMap<object, Map<string, Saved>>();
const savedOf = (renderer: object) => {
  let saved = hidden.get(renderer);
  if (!saved) hidden.set(renderer, (saved = new Map()));
  return saved;
};

export const Timer = defineComponent({
  name: "Timer",
  props: TimerSchema,
  description:
    "Countdown with start, pause and reset. It counts the bound seconds down to 0, so other statements can react, e.g. $left == 0.",
  component: function TimerBinding({ props, statementId }) {
    const name = useFieldName(props.label, statementId, "Timer", props);
    const field = useStateField(name, props.seconds);
    const streaming = useIsStreaming();
    const seconds = typeof field.value === "number" ? field.value : Number(field.value);
    const saved = savedOf(useGetFieldValue());
    const key = `${useFormName() ?? ""}\u0000${name}`;
    // A timer hidden while running counted on: take off the seconds it was away. If its value
    // was changed meanwhile, that value wins and the timer starts afresh.
    const [resume] = useState(() => {
      const s = saved.get(key);
      if (!s || s.left !== seconds) return undefined;
      const left = s.running
        ? Math.max(0, s.left - Math.floor((Date.now() - s.at) / 1000))
        : s.left;
      return { running: s.running && left > 0, startedAt: s.startedAt, left };
    });
    useEffect(() => {
      if (resume && resume.left !== seconds) field.setValue(resume.left);
      // Once, on mount.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const run = useRef({ running: false, startedAt: null as number | null, left: seconds });
    run.current.left = seconds;
    useEffect(
      () => () => {
        saved.set(key, { ...run.current, at: Date.now() });
      },
      [saved, key],
    );
    return (
      <TimerView
        seconds={seconds}
        onSecondsChange={field.setValue}
        label={props.label}
        disabled={streaming}
        resume={resume}
        onRunChange={(running, startedAt) => {
          run.current.running = running;
          run.current.startedAt = startedAt;
        }}
      />
    );
  },
});
