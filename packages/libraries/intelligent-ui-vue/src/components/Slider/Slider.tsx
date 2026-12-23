import { clsx } from "clsx";
import { defineComponent, shallowRef, type PropType } from "vue";
import { fieldStyles } from "../../common/components/Field/field.styles";
import { names, sliderStyles, THUMB } from "../../common/components/Slider/slider.styles";
import { numberText } from "../../common/shared/text";
import { usePageEffect } from "../../vue/effect";
import { useUniqueId } from "../../vue/id";
import { onEdit } from "../../vue/input";
import { text } from "../../vue/props";
import { style } from "../../vue/style";

export interface SliderMark {
  value: number;
  label: string;
}

/** Whether labels closer than 6px touch, at the row's width. Undefined when nothing can be measured. */
function touching(row: HTMLElement): boolean | undefined {
  // With no layout (jsdom, or hidden) there is nothing to measure, so no canvas is asked for.
  if (!row.getClientRects().length) return undefined;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  const rtl = getComputedStyle(row).direction === "rtl";
  const spans = [...row.children] as HTMLElement[];
  const cs = getComputedStyle(spans[0]);
  // The font shorthand reads empty once tabular-nums is set, so build it from its parts.
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const boxes = spans
    .map((span) => {
      const x = rtl ? span.offsetLeft + span.offsetWidth : span.offsetLeft;
      const w = ctx.measureText(span.textContent ?? "").width;
      // A label hangs inward from an end of the track, on the side its direction puts it.
      const hangsRight = (span.dataset["edge"] === "start") !== rtl;
      const left = !span.dataset["edge"] ? x - w / 2 : hangsRight ? x - 9 : x + 9 - w;
      return { left, right: left + w };
    })
    .sort((a, b) => a.left - b.left);
  return boxes.some((b, i) => i > 0 && b.left < boxes[i - 1].right + 6);
}

/** A range with its label and value above, and optional marks under the track. */
export const Slider = defineComponent({
  name: "Slider",
  props: {
    value: { type: Number, required: true },
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    step: Number,
    label: text(),
    /** Formats the value: a currency sign goes before it ("$5"), anything else after ("45%"). */
    unit: text(),
    /** Labels under the track. */
    marks: Array as PropType<SliderMark[] | null>,
  },
  emits: { change: (_: number) => true },
  setup(props, { emit }) {
    const id = useUniqueId();
    const markRow = shallowRef<HTMLElement>();
    // Labels that touch alternate between two lines, each wrapping within its room.
    const crowded = shallowRef(false);

    const range = () => {
      const min = Number.isFinite(props.min) ? props.min : 0;
      const max = Number.isFinite(props.max) && props.max > min ? props.max : min + 100;
      const value = Number.isFinite(props.value) ? Math.min(max, Math.max(min, props.value)) : min;
      return { min, max, value };
    };
    const marksIn = (min: number, max: number) =>
      (props.marks ?? []).filter(
        (m) => m && Number.isFinite(m.value) && m.value >= min && m.value <= max,
      );
    const edit = onEdit(
      (value) => emit("change", Number(value)),
      () => range().value,
    );

    // The marks and the range arrive one after the other while a program streams in.
    usePageEffect(
      () => {
        const { min, max } = range();
        const marks = marksIn(min, max);
        return [
          marks.map((m) => `${m.value}:${m.label}`).join("|"),
          marks.length,
          min,
          max,
        ] as const;
      },
      ([, count]) => {
        const row = markRow.value;
        if (!row || count < 2) return;
        const update = () => {
          crowded.value = touching(row) ?? crowded.value;
        };
        update();
        if (typeof ResizeObserver === "undefined") return;
        const resize = new ResizeObserver(update);
        resize.observe(row);
        return () => resize.disconnect();
      },
    );

    const drawMarks = (min: number, max: number) => {
      const marks = marksIn(min, max);
      if (!marks.length) return null;
      const order = marks.map((m) => m.value).sort((a, b) => a - b);
      const rank = (m: SliderMark) => order.indexOf(m.value);
      return (
        <div
          ref={markRow}
          class={clsx(sliderStyles.marks, names.marks)}
          data-crowded={crowded.value || undefined}
          aria-hidden="true"
        >
          {marks.map((m, i) => {
            const at = (m.value - min) / (max - min);
            const edge = at <= 0.02 ? "start" : at >= 0.98 ? "end" : undefined;
            const line = rank(m) % 2;
            const room = Math.min(
              ...marks
                .filter((o) => o !== m && rank(o) % 2 === line)
                .map((o) => Math.abs(o.value - m.value) / (max - min)),
            );
            const share = edge ? `${room / 2} + ${THUMB} / 2 - 3px` : `${room} - 6px`;
            return (
              <span
                key={i}
                class={clsx(sliderStyles.mark, names.mark)}
                data-edge={edge}
                style={style({
                  insetInlineStart: `calc(${THUMB} / 2 + (100% - ${THUMB}) * ${at})`,
                  gridRow: crowded.value ? line + 1 : undefined,
                  maxWidth:
                    crowded.value && Number.isFinite(room)
                      ? `calc((100% - ${THUMB}) * ${share})`
                      : undefined,
                })}
              >
                {m.label}
              </span>
            );
          })}
        </div>
      );
    };

    return () => {
      const { label, unit } = props;
      const { min, max, value } = range();
      // The readout shows what the value really is, even outside min..max where the thumb stops.
      const shown = numberText(Number.isFinite(props.value) ? props.value : value);
      const readout = /^[$€£¥₹]/.test(unit ?? "") ? `${unit}${shown}` : `${shown}${unit ?? ""}`;
      return (
        <div class={clsx(sliderStyles.root, names.root)}>
          {label || unit ? (
            <div class={clsx(sliderStyles.head, names.head)}>
              <label for={id} class={clsx(fieldStyles.label, sliderStyles.label, names.label)}>
                {label}
              </label>
              <output for={id} class={clsx(sliderStyles.output, names.output)}>
                {readout}
              </output>
            </div>
          ) : null}
          <input
            id={id}
            class={clsx(sliderStyles.range, names.range)}
            type="range"
            min={min}
            max={max}
            step={props.step && props.step > 0 ? props.step : 1}
            value={value}
            aria-label={label ? undefined : "Value"}
            aria-valuetext={readout}
            onInput={edit}
          />
          {drawMarks(min, max)}
        </div>
      );
    };
  },
});
