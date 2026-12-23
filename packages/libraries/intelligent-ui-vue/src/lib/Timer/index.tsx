import {
  isReactiveAssign,
  useFormName,
  useGetFieldValue,
  useIsStreaming,
} from "@openuidev/vue-lang";
import { getCurrentInstance, onMounted } from "vue";
import { definitions } from "../../common/lib/definitions";
import { Timer as TimerView } from "../../components/Timer/Timer";
import { usePageEffect } from "../../vue/effect";
import { bind } from "../bind";
import { useField, useFieldName } from "../controls";

type Run = { running: boolean; startedAt: number | null };
type Saved = Run & { left: number; at: number; stop?: () => void };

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

export const Timer = bind(definitions.Timer, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => "Timer",
  );
  const field = useField(name, () => p.props.seconds ?? 0);
  const streaming = useIsStreaming();
  const seconds = () => (typeof field.value === "number" ? field.value : Number(field.value));
  const getValue = useGetFieldValue();
  const form = useFormName();
  const saved = savedOf(getValue);
  const key = () => `${form?.value ?? ""}\u0000${name()}`;
  const readVar = ({ target, path = [] }: { target: string; path?: (string | number)[] }) =>
    path.reduce<unknown>(
      (value, step) => (value as Record<string | number, unknown> | undefined)?.[step],
      getValue(undefined, target),
    );

  // A timer hidden while running counted on, unless its value was changed meanwhile.
  const resumed = () => {
    const last = saved.get(key());
    if (!last || last.left !== seconds()) return undefined;
    const gone = last.running ? Math.floor((Date.now() - last.at) / 1000) : 0;
    const left = Math.max(0, last.left - gone);
    return { running: last.running && left > 0, startedAt: last.startedAt, left };
  };
  const resume = resumed();
  onMounted(() => {
    if (resume && resume.left !== seconds()) field.setValue(resume.left);
  });

  let run: Run = { running: false, startedAt: null };
  const instance = getCurrentInstance();
  usePageEffect(
    () => [key()] as const,
    ([here]) => {
      saved.get(here)?.stop?.();
      const answer = answerOf(instance?.proxy?.$el as Element | null);
      return () => {
        const away: Saved = { ...run, left: seconds(), at: Date.now() };
        saved.set(here, away);
        if (!away.running) return;
        // Hidden, it counts on for the statements that read it, while its answer is on the page.
        const { seconds: bound } = p.props;
        const [formName, fieldName] = [form?.value, name()];
        const read = () =>
          Number(isReactiveAssign(bound) ? readVar(bound) : getValue(formName, fieldName));
        const write = field.setValue;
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
    },
  );

  return () => (
    <TimerView
      seconds={seconds()}
      onSecondsChange={(next) => field.setValue(next)}
      label={p.props.label}
      disabled={streaming.value}
      resume={resume}
      onRunChange={(running, startedAt) => {
        run = { running, startedAt };
      }}
    />
  );
});
