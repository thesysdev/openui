import { clsx } from "clsx";
import { defineComponent, shallowRef, watch, type PropType } from "vue";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { names, timerStyles } from "../../common/components/Timer/timer.styles";
import { usePageEffect } from "../../vue/effect";
import { optionalBoolean, text } from "../../vue/props";
import { Button } from "../Button/Button";

const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
};

/** A countdown with start, pause and reset. */
export const Timer = defineComponent({
  name: "Timer",
  props: {
    /** Seconds left. The timer counts it down through `secondsChange`. */
    seconds: { type: Number, required: true },
    label: text(),
    /** Disables start and reset, e.g. while the answer is still streaming. */
    disabled: optionalBoolean,
    /** Where a timer shown again left off: running, and what Reset goes back to. */
    resume: Object as PropType<{ running: boolean; startedAt: number | null }>,
  },
  emits: {
    secondsChange: (_: number) => true,
    runChange: (_running: boolean, _startedAt: number | null) => true,
  },
  setup(props, { emit }) {
    const left = () =>
      Number.isFinite(props.seconds) ? Math.max(0, Math.floor(props.seconds)) : 0;
    const running = shallowRef(props.resume?.running ?? false);
    // What Reset goes back to: the value when the countdown first started.
    const startedAt = shallowRef(props.resume?.startedAt ?? null);

    // What this timer last wrote or was given. Several seconds can pass before the page follows.
    let count = left();
    const write = (seconds: number) => {
      count = seconds;
      emit("secondsChange", seconds);
    };
    // A value this timer did not write (a mode switch) is a new duration, so Reset returns to it.
    watch(left, (seconds) => {
      if (seconds === count) return;
      count = seconds;
      if (startedAt.value !== null) startedAt.value = running.value ? seconds : null;
    });

    usePageEffect(
      () => [running.value, startedAt.value] as const,
      ([isRunning, from]) => emit("runChange", isRunning, from),
    );
    usePageEffect(
      () => [running.value] as const,
      ([isRunning]) => {
        if (!isRunning) return;
        const id = setInterval(() => {
          write(Math.max(0, count - 1));
          if (count === 0) running.value = false;
        }, 1000);
        return () => clearInterval(id);
      },
    );

    const toggle = () => {
      if (!running.value) startedAt.value ??= left();
      running.value = !running.value;
    };
    const reset = () => {
      running.value = false;
      if (startedAt.value !== null) write(startedAt.value);
      startedAt.value = null;
    };

    return () => {
      const { label, disabled } = props;
      const seconds = left();
      const isRunning = running.value;
      const fresh = startedAt.value === null;
      return (
        <div
          class={clsx(timerStyles.root, names.root)}
          data-state={seconds === 0 && !fresh ? "done" : isRunning ? "running" : undefined}
          role="timer"
          aria-label={label || "Timer"}
        >
          <div class={clsx(timerStyles.read, names.read)}>
            {label ? <span class={clsx(fieldStyles.label, fieldNames.label)}>{label}</span> : null}
            <span class={clsx(timerStyles.time, names.time)}>{clock(seconds)}</span>
          </div>
          <div class={clsx(timerStyles.actions, names.actions)}>
            <Button
              variant="solid"
              size="sm"
              icon={isRunning ? "pause" : "play"}
              disabled={disabled || seconds === 0}
              onClick={toggle}
            >
              {() => (isRunning ? "Pause" : fresh || seconds === 0 ? "Start" : "Resume")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon="rotate-ccw"
              disabled={disabled || fresh}
              onClick={reset}
            >
              {() => "Reset"}
            </Button>
          </div>
        </div>
      );
    };
  },
});
